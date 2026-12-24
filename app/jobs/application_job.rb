class ApplicationJob < ActiveJob::Base
  # Required jobs must fail the transaction if Active Job refuses the enqueue.
  def self.perform_later!(*, **)
    perform_later(*, **) { |job| raise job.enqueue_error if job.enqueue_error } ||
      raise(ActiveJob::EnqueueError, "Could not enqueue #{name}")
  end
end
