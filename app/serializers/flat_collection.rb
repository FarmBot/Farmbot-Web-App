# For lists whose serializer attributes are all database columns. Keep type
# casting and serializer overrides without building an ActiveRecord per row.
class FlatCollection
  def initialize(*serializers, &serializer_for)
    columns = serializers.flat_map(&:_attributes).uniq
    @row = Struct.new(*columns) do
      alias read_attribute_for_serialization []
    end
    @serializer_for = serializer_for || ->(_) { serializers.first }
  end

  def serialize(scope)
    scope.pluck(*@row.members).map do |values|
      row = @row.new(*values)
      @serializer_for.call(row).new(row).attributes
    end
  end
end
