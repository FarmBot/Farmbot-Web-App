module Fragments
  class Show < Mutations::Command
    TERMINATORS = %w[nothing internal_entry_point].freeze
    EMPTY_FRAGMENT = { kind: "internal_farm_event",
                       args: {},
                       body: [] }

    required do
      duck :owner, methods: [:fragment_owner?, :id]
    end

    def execute
      if fragment
        node2cs(cache.get_next(entry_node))
      else
        EMPTY_FRAGMENT
      end
    end

    private

    def node2cs(node)
      standard = cache.get_standard_pairs(node)
                      .each_with_object({}) do |(key, value), acc|
        acc[key] = node2cs(value)
      end
      result = {
        comment: node.comment,
        kind: cache.kind(node).value,
        args: cache.get_primitive_pairs(node).merge(standard),
        body: recurse_into_body(cache.get_body(node)),
      }
      result.delete(:body) if result[:body].empty?
      result.delete(:comment) if result[:comment].blank?
      result
    end

    def recurse_into_body(node)
      body = []
      until TERMINATORS.include?(cache.kind(node).value)
        body << node2cs(node)
        node = cache.get_next(node)
      end
      body
    end

    def fragment
      return owner.fragment if owner.is_a?(SequenceVersion)

      @fragment ||= Fragment.where(owner: owner).first
    end

    def entry_node
      entry_id = Kind.entry_point.id
      fragment.nodes.find { |node| node.kind_id == entry_id }
    end

    def cache
      @cache ||= Cache.new(fragment)
    end
  end
end
