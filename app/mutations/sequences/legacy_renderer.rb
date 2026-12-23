module Sequences
  # Convert the stored primary and edge nodes into nested CeleryScript.
  class LegacyRenderer
    def initialize(sequence)
      @nodes = sequence.primary_nodes.index_by(&:id)
      @arguments = @nodes.values.select(&:parent_arg_name).group_by(&:parent_id)
      @edges = sequence.edge_nodes.group_by(&:primary_node_id)
    end

    def run
      render(@nodes.each_value.find { |node| node.kind == "sequence" })
    end

    private

    def render(node)
      args = {}
      @edges[node.id]&.each { |edge| args[edge.kind] = edge.value }
      @arguments[node.id]&.each { |arg| args[arg.parent_arg_name] = render(arg) }
      result = { kind: node.kind, args: args }

      # A sequence always includes its body, even when it has no steps.
      child = @nodes.fetch(node.body_id)
      steps = []
      until child.kind == "nothing"
        steps << render(child)
        child = @nodes.fetch(child.next_id)
      end
      result[:body] = steps if node.kind == "sequence" || steps.any?
      result[:comment] = node.comment if node.comment
      result
    end
  end
end
