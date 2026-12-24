module Points
  class Destroy < Mutations::Command
    STILL_IN_USE = "Could not delete %s. Items are in use by %s."
    JUST_ONE = "Could not delete %s. Item is in use by %s."

    required do
      model :device, class: Device
    end

    optional do
      array :point_ids, class: Integer
      model :point, class: Point
    end

    P = :point
    S = :sequence

    def validate
      maybe_wrap_ids
      problems = point_usage.each_with_object({ S => [], P => [] }) do |usage, total|
        owner, point = usage
        total[S].push(owner_name(owner))
        total[P].push(point.fancy_name)
      end

      p = problems[P].sort.uniq.join(", ")

      if p.present?
        owners = problems[S].sort.uniq.join(", ")
        message = point_ids.many? ? STILL_IN_USE : JUST_ONE
        problems = format(message, p, owners)

        add_error :whoops, :in_use, problems
      end
    end

    def execute
      AutoSyncBatchJob.transaction do
        removed = points.order(:id).lock.to_a
        ids = removed.map(&:id)
        clean_up_groups(ids)
        device.points.where(id: ids).delete_all
        Point.sync_removals(device, ids)
        removed
      end
    end

    private

    def clean_up_groups(ids)
      items = PointGroupItem.where(point_id: ids)
      group_ids = items.distinct.pluck(:point_group_id)
      items.delete_all
      groups = device.point_groups.where(id: group_ids)
      groups.update_all(updated_at: Time.current)
      groups.find_in_batches do |batch|
        members = PointGroupSerializer.members_for(batch)
        batch.each do |group|
          # Use a fresh label so the original client accepts updated membership.
          group.broadcast!(SecureRandom.uuid) do
            PointGroupSerializer.new(group, members: members).as_json
          end
        end
      end
    end

    def points
      @points ||= Point.where(id: point_ids, device: device)
    end

    def every_tool_id_as_json
      points
        .where
        .not(tool_id: nil)
        .pluck(:tool_id)
        .uniq
        .map(&:to_json)
        .map(&:to_i)
    end

    def point_seq
      @point_seq ||= InUsePoint
        .where(point_id: points.pluck(:id))
        .to_a
    end

    def resource_update_seq
      @resource_update_seq ||= ResourceUpdateStep
        .includes(:point)
        .where(point_id: points.select(:id))
    end

    def tool_seq
      @tool_seq ||= InUseTool
        .where(tool_id: every_tool_id_as_json, device_id: device.id)
        .to_a
    end

    def point_usage
      @point_usage ||= sequence_point_usage + fragment_point_usage
    end

    def sequence_point_usage
      @sequence_point_usage ||= sequence_usage
        .group_by(&:sequence_id)
        .to_a
        .flat_map do |(sequence_id, data)|
        sequence = sequence_owners[sequence_id]
        next [] unless sequence

        (data || []).map { |point| [sequence, point] }
      end
    end

    def sequence_usage
      @sequence_usage ||= tool_seq + point_seq + resource_update_seq
    end

    def sequence_owners
      @sequence_owners ||= Sequence
        .where(id: sequence_usage.map(&:sequence_id).uniq)
        .index_by(&:id)
    end

    def fragment_point_usage
      @fragment_point_usage ||= begin
        # Arel serializes each YAML value separately instead of encoding the array.
        primitives = Primitive.where(fragment_id: fragment_owner_ids)
          .where(Primitive.arel_table[:value].in(point_ids))
        pairs = PrimitivePair
          .includes(:primitive)
          .where(arg_name_id: ArgName.find_or_create_by!(value: "pointer_id").id)
          .where(primitive_id: primitives.select(:id))
        return [] if pairs.empty?

        owners = Fragment
          .includes(:owner)
          .where(id: pairs.map(&:fragment_id).uniq)
          .index_by(&:id)
        points_by_id = points.index_by(&:id)

        pairs.each_with_object([]) do |pair, result|
          owner = owners[pair.fragment_id]&.owner
          point = points_by_id[pair.primitive.value]
          result.push([owner, point]) if owner && point
        end
      end
    end

    def fragment_owner_ids
      @fragment_owner_ids ||= Fragment
        .where(device_id: device.id,
               owner_type: [FarmEvent.name, Regimen.name])
        .pluck(:id)
    end

    def owner_name(owner)
      "#{owner.class.name} '#{owner.fancy_name}'"
    end

    def maybe_wrap_ids
      raise "NO" unless (point || point_ids)

      inputs[:point_ids] = [point.id] if point
    end
  end
end
