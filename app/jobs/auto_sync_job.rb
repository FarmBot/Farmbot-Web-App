# Meteor.JS on a budget. When a model changes on the API, we queue a background
# job to tell browsers and bots about it so they can update their data in
# realtime. See: ApplicationRecord.
class AutoSyncJob < ApplicationJob
  queue_as :default
  MAX_AGE_SECONDS = 2.minutes.to_i

  def perform(*message)
    self.class.deliver(*message)
  end

  def self.deliver(broadcast_payload, id, channel, created_at_utc_integer)
    return if Time.now.to_i - created_at_utc_integer >= MAX_AGE_SECONDS

    Transport.current.amqp_send(broadcast_payload, id, channel)
  end
end
