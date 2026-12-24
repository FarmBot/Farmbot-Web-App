class RegimenSerializer < ApplicationSerializer
  attributes :name, :color, :device_id, :body, :regimen_items

  def regimen_items
    object.regimen_items.map { |item| RegimenItemSerializer.new(item).attributes }
  end
end
