# Not to be confused with "plants"- This is used for garden planning and does
# not represent a real plant in the dirt.
class PlantTemplate < ApplicationRecord
  belongs_to :device
  belongs_to :saved_garden

  Row = Struct.new(:id, :saved_garden_id, :device_id, :radius, :x, :y, :z,
                   :name, :openfarm_slug, :created_at, :updated_at)

  PlantFields = Struct.new(:name, :openfarm_slug, :radius, :x, :y, :z)

  def self.plant_attributes(scope)
    collection(scope, PlantFields)
  end

  def self.collection(scope, fields = Row)
    scope.pluck(*fields.members).map { |values| fields.new(*values).to_h }
  end
end
