class ApplicationRecord < ActiveRecord::Base
  self.abstract_class = true
  after_create :maybe_broadcast
  after_update :maybe_broadcast
  after_destroy :maybe_broadcast

  def self.auto_sync_paused
    (RequestStore.store[:auto_sync_paused] || {})[self]
  end

  DONT_BROADCAST = %w[created_at
                      last_saw_api
                      last_sign_in_at
                      last_sign_in_ip
                      sign_in_count
                      updated_at
                      current_sign_in_ip
                      current_sign_in_at
                      fbos_version]

  def gone?
    destroyed? || self.try(:discarded?)
  end

  def the_changes
    self.saved_changes.except(*self.class::DONT_BROADCAST)
  end

  # Determine if the changes to the model are worth broadcasting or not.
  # Reduces network noise.
  def notable_changes?
    !the_changes.empty?
  end

  # Perform table operations without triggering
  # echo-ey auto_syncs.
  def self.auto_sync_debounce
    paused_models = RequestStore.store[:auto_sync_paused] ||= {}
    previously_paused = paused_models[self]
    paused_models[self] = true
    begin
      result = yield
      result.update!(updated_at: Time.now)
    ensure
      paused_models[self] = previously_paused
    end
    result.broadcast!
    result
  end

  def broadcast?
    return false if self.class.auto_sync_paused
    return false unless current_device
    return false unless (gone? || notable_changes?)

    return true
  end

  def maybe_broadcast
    self.broadcast! if broadcast?
  end

  # For device-owned rows whose only destroy callback is sync. Remove any
  # dependents in the block while their parents are locked.
  # Lock the exact set before deleting so concurrent inserts and stale IDs
  # never produce spurious removal messages.
  def self.delete_all_and_sync(device)
    AutoSyncBatchJob.transaction do
      scope = where(device: device)
      ids = scope.reorder(:id).lock.ids
      yield ids if block_given?
      scope.where(id: ids).delete_all
      sync_removals(device, ids)
    end
  end

  def self.sync_removals(device, ids)
    return if auto_sync_paused || device.id == RequestStore.store[:provisioning_device_id]

    label = Transport.current.current_request_id
    payload = { args: { label: label }, body: nil }.to_json
    now = Time.now.utc.to_i
    ids.each { |id| AutoSyncBatchJob.push(payload, device.id, "sync.#{base_class.name}.#{id}", now) }
  end

  # REMEMBER: Subclasses might override this! - RC
  def body_as_json
    gone? ? nil : force_serialization
  end

  def force_serialization
    serializer = ActiveModel::Serializer.serializer_for(self)
    if serializer
      serializer.new(self).as_json
    else
      self.as_json
    end
  end

  def broadcast_payload(label)
    { args: { label: label }, body: block_given? ? yield : body_as_json }.to_json
  end

  # Overridable
  def name_used_when_syncing
    self.class.name
  end

  def chan_name
    "sync.#{name_used_when_syncing}.#{self.id}"
  end

  def current_device
    @current_device ||= (Device.current || self.try(:device))
  end

  def broadcast!(label = Transport.current.current_request_id, &)
    return self if current_device && current_device.id == RequestStore.store[:provisioning_device_id]

    if current_device
      AutoSyncBatchJob.push(broadcast_payload(label, &), current_device.id, chan_name, Time.now.utc.to_i)
    end
    self
  end

  def manually_sync!
    device && (device.auto_sync_transaction do
      update!(updated_at: Time.now)
    end)
    self
  end
end
