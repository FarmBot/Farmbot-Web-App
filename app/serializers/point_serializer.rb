class PointSerializer
  SERIALIZERS = Point::POINTER_KINDS.index_with { |kind| "#{kind}Serializer".constantize }
  ROWS = FlatCollection.new(*SERIALIZERS.values) do |point|
    SERIALIZERS.fetch(point.pointer_type)
  end

  def self.collection(points)
    ROWS.serialize(points)
  end
end
