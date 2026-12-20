# ABOUT THIS CLASS:
#   CsHeap creates an in memory representation of a Flat IR tree using array
#   indexes (HeapAddress instances, really). This class takes a flat IR tree
#   from memory and converts `HeapAddress`es to SQL primary/foreign keys.
module CeleryScript
  class FirstPass < Mutations::Command
    using Sequences::CanonicalCeleryHelpers
    # The following constants are abbreviations of the full name, since the
    # full name is quite long and they are referenced frequently in the code.
    # Just remember that "B" is "BODY", "K" is "KIND", etc...
    B = CeleryScript::CsHeap::BODY
    C = CeleryScript::CsHeap::COMMENT
    K = CeleryScript::CsHeap::KIND
    L = CeleryScript::CsHeap::LINK
    N = CeleryScript::CsHeap::NEXT
    P = CeleryScript::CsHeap::PARENT
    NULL = CeleryScript::CsHeap::NULL

    required do
      model :sequence, class: Sequence
      body
      args
    end

    def validate
      #       IF YOU REMOVE THIS BAD STUFF WILL HAPPEN:
      #       version is never user definable!
      sequence_hash[:args] =
        Sequence::DEFAULT_ARGS.merge(sequence_hash[:args] || {})
      # See comment above ^ TODO: Investigate removal now that EdgeNodes exist.
    end

    def execute
      ActiveRecord::Base.transaction do
        # Reserve IDs first so circular links can be inserted in one pass.
        ids = primary_node_ids
        models = flat_ir.map.with_index do |node, index|
          PrimaryNode.new(id: ids[index], kind: node[K], sequence: sequence, comment: node[C],
                          parent_arg_name: parent_arg_name_for(node, index),
                          body_id: ids.fetch(node[B].to_i), parent_id: ids.fetch(node[P].to_i),
                          next_id: ids.fetch(node[N].to_i))
        end

        edges = []
        flat_ir.each_with_index do |node, index|
          model = models[index]
          # insert_all! skips validations and the next-node callback.
          model.validate!
          model.next_must_be_body_node(models.fetch(node[N].to_i))

          node.each do |key, value|
            next if key.to_s.start_with?(L)

            edges << { kind: key, value: value, sequence_id: sequence.id, primary_node_id: model.id }
          end
        end
        rows = models.map { |model| model.attributes.except("created_at", "updated_at") }
        inserted = PrimaryNode.insert_all!(rows, returning: PrimaryNode.column_names)
        EdgeNode.insert_all!(edges, returning: false)
        inserted.map { |row| PrimaryNode.instantiate(row) }.index_by(&:id).values_at(*ids)
      end
    end

    private

    def primary_node_ids
      PrimaryNode.with_connection do |db|
        sequence_name = db.quote(PrimaryNode.sequence_name)
        db.select_values("SELECT nextval(#{sequence_name}) FROM generate_series(1, #{flat_ir.size})")
      end
    end

    # Index every primary node in memory by its `HeapAddress`.
    # We need this info in order to fill out the `parent_arg_name` of a node.
    def every_primary_link
      @every_primary_link ||= flat_ir
        .map do |x|
          x
            .except(B, C, K, L, N, P)
            .invert
            .to_a
            .select { |(k, _v)| k.is_a?(HeapAddress) }
        end
        .map(&:to_h)
        .reduce({}, :merge)
    end

    def parent_arg_name_for(node, index)
      resides_in_args = (node[N] == NULL) && (node[P] != NULL)
      link_symbol = every_primary_link[HeapAddress[index]]
      needs_p_arg_name = (resides_in_args && link_symbol)
      parent_arg_name = (needs_p_arg_name ? link_symbol.to_s.gsub(L, "") : nil)
      return parent_arg_name
    end

    def sequence_hash
      @sequence_hash ||=
        HashWithIndifferentAccess.new(kind: "sequence", args: args, body: body)
    end

    def flat_ir
      @flat_ir ||= Slicer.new.run!(sequence_hash)
    end
  end
end
