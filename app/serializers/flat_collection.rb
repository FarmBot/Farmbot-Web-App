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
      serializer = @serializer_for.call(row).new(row)
      # Avoid allocating an intermediate key/value array per field per row.
      attributes = {}
      serializer.class._attributes_data.each do |key, field|
        attributes[key] = field.value(serializer) unless field.excluded?(serializer)
      end
      attributes
    end
  end
end
