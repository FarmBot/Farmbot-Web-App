module Points
  # Created inside the device lock, never from user-supplied mutation inputs.
  class Batch
    attr_accessor :point_count, :purge_checked, :warned
    attr_reader :curve_checks

    def initialize(rows)
      @rows = rows
      @curve_checks = {}
      # A conflicting tool assignment needs its own savepoint.
      @bulk = rows.none? { |row| row[:body].key?(:tool_id) }
    end

    def save(point)
      @bulk ? point.validate! : point.save!
    end

    def finish(results)
      changed = results.grep(Point).select(&:has_changes_to_save?)
      write(changed) if @bulk && changed.any?
      results.map.with_index do |point, index|
        next point unless point.is_a?(Point)

        payload = point.force_serialization
        if @bulk && !point.class.auto_sync_paused && (point.gone? || point.has_changes_to_save?)
          point.broadcast!(@rows[index][:label]) { point.gone? ? nil : payload }
        end
        payload
      end
    end

    private

    def write(points)
      now = Time.current
      points.each { |p| p.updated_at = now }
      if points.first.new_record?
        # Reserve IDs so label order never depends on SQL RETURNING order.
        ids = Point.with_connection do |db|
          db.select_values("SELECT nextval(#{db.quote(Point.sequence_name)}) FROM generate_series(1, #{points.size})")
        end
        points.zip(ids) { |p, id| p.assign_attributes(id: id, created_at: now) }
        Point.insert_all!(points.map(&:attributes), returning: false)
      else
        # Edits only contain distinct, locked rows belonging to the current device.
        Point.upsert_all(points.map(&:attributes), unique_by: :id, returning: false)
      end
    end
  end
end
