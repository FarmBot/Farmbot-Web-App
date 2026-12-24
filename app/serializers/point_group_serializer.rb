class PointGroupSerializer < ApplicationSerializer
  attributes :name, :point_ids, :sort_type, :criteria

  def self.members_for(groups)
    members = Hash.new { |hash, id| hash[id] = [] }
    PointGroupItem.where(point_group_id: groups.map(&:id))
                  .pluck(:point_group_id, :point_id)
                  .each { |group, point| members[group] << point }
    members
  end

  def point_ids
    instance_options.dig(:members, object.id) || object.point_group_items.pluck(:point_id)
  end

  def criteria
    # Older records can contain both symbol and string keys for the same field.
    (object.criteria || PointGroup::DEFAULT_CRITERIA).deep_symbolize_keys
  end
end
