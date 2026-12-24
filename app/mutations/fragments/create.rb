module Fragments
  class Create < Mutations::Command
    BAD_AST = "Node 0 must be present. Node 0 must be a 'nothing' node."
    BLANK = ""
    BODY = "__body"
    ENTRY = "internal_entry_point"
    INSTANCE = "instance"
    KIND = "__KIND__"
    NAME = "name"
    NEXT = "__next"
    NOTHING = "nothing"
    COMMENT = "__COMMENT__"
    PARENT = "__parent"
    US = "__"
    H = CeleryScript::HeapAddress
    KINDS = CeleryScriptSettingsBag::Corpus.as_json[:nodes].pluck(NAME).sort.map(&:to_s)
    required do
      duck :owner, methods: [:device, :fragment_owner?]
      array :flat_ast do
        hash { duck :*, methods: [] }
      end
    end

    def execute
      # LEGACY SHIM:
      #  1. CelerySlicer inserts a `nothing` node at the start of the flat_ast
      #  2. The new Fragment table expects an ENTRY node at position 0 of the
      #     flat_ast
      #  3. This is the fast solution. When all resources switch to the new
      #     `Fragment` table, we can modify the Slicer to use ENTRY at pos 0.
      #  TODO: Store sequence ASTs in fragment table, eventually.
      #          -RC 12 DEC 18
      nodes[0] = entry_node # <= THIS MATTERS
      flat_ast.each_with_index do |flat_node, index|
        node = nodes.fetch(index)
        flat_node.without(KIND).map do |(k, v)|
          next unless k.starts_with?(US)

          case k
          when PARENT then nodes.fetch(index).parent = nodes.fetch(v.value)
          when NEXT then nodes.fetch(index).next = nodes.fetch(v.value)
          when BODY then nodes.fetch(index).body = nodes.fetch(v.value)
          when COMMENT then node.comment = flat_node.fetch(COMMENT)
          else
            arg_name = ArgName.cached_by_value(k.gsub(US, BLANK))
            standard_pairs.push(fragment: fragment,
                                arg_set: node.arg_set,
                                arg_name: arg_name,
                                node: nodes.fetch(flat_node.fetch(k).value))
          end
        end
      end

      entry_node.next = nodes.fetch(1)

      Node.transaction(requires_new: true) do
        fragment.save!
        insert_graph
        insert_pairs(PrimitivePair, primitive_pairs)
        insert_pairs(StandardPair, standard_pairs)
      end
      fragment
    end

    def nodes
      @nodes ||= flat_ast.map do |flat_node|
        kind = Kind.cached_by_value(flat_node.fetch(KIND))
        real_node = Node.new(kind: kind,
                             fragment: fragment,
                             parent: entry_node,
                             next: entry_node,
                             body: entry_node)
        arg_set = ArgSet.new(node: real_node, fragment: fragment)
        flat_node.without(KIND, INSTANCE).map do |(k, v)|
          next if k.starts_with?(US)

          arg_name = ArgName.cached_by_value(k.gsub(US, BLANK))
          # The new fragment owns every value. Reuse repeated values locally.
          primitive = primitives[v] ||= Primitive.new(value: v, fragment: fragment)
          primitive_pairs.push(arg_name: arg_name,
                               arg_set: arg_set,
                               primitive: primitive,
                               fragment: fragment)
        end
        real_node
      end
    end

    # Reserve IDs before inserting because the node graph can contain cycles.
    def insert_graph
      args = nodes.filter_map(&:arg_set)
      assign_ids(Node, nodes)
      assign_ids(ArgSet, args)
      assign_ids(Primitive, primitives.values)
      node_rows = nodes.map do |node|
        node.validate!
        { id: node.id, fragment_id: fragment.id, kind_id: node.kind_id,
          parent_id: node.parent&.id, next_id: node.next&.id, body_id: node.body&.id,
          comment: node.comment }
      end
      arg_rows = args.map do |arg|
        { id: arg.id, fragment_id: fragment.id, node_id: arg.node.id }
      end
      primitive_rows = primitives.values.map do |primitive|
        primitive.validate!
        { id: primitive.id, fragment_id: fragment.id, value: primitive.value }
      end
      Node.insert_all!(node_rows, returning: false)
      ArgSet.insert_all!(arg_rows, returning: false)
      Primitive.insert_all!(primitive_rows, returning: false)
    end

    def assign_ids(model, records)
      return if records.empty?

      model.with_connection do |db|
        sequence_name = db.quote(model.sequence_name)
        ids = db.select_values("SELECT nextval(#{sequence_name}) FROM generate_series(1, #{records.size})")
        records.each_with_index { |record, i| record.id = ids.fetch(i) }
      end
    end

    # Only internal links remain once the nodes and values have been saved.
    def insert_pairs(model, pairs)
      rows = pairs.map do |pair|
        pair.to_h { |name, record| ["#{name}_id", record.id] }
      end
      model.insert_all!(rows, returning: false)
    end

    def primitive_pairs
      @primitive_pairs ||= []
    end

    def standard_pairs
      @standard_pairs ||= []
    end

    def primitives
      @primitives ||= {}
    end

    def fragment
      @fragment ||= Fragment.new(device: owner.device, owner: owner)
    end

    def entry_node
      @entry_node ||= Node.new(kind: Kind.cached_by_value(ENTRY),
                               fragment: fragment)
    end
  end
end
