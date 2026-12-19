# A human
class User < ApplicationRecord
  class AlreadyVerified < StandardError; end

  # A line like `TOS_URL=` in .env arrives as an empty string. Treat that the
  # same as an unset variable, which is also what the frontend does.
  def self.env_setting(key)
    ENV[key].presence
  end

  # Only TRUE (case-insensitive) enables this setting.
  # Anything else, including blank or unset, means false.
  def self.env_flag(key)
    env_setting(key).to_s.strip.casecmp?("TRUE")
  end

  ENFORCE_TOS = env_setting("TOS_URL") || false
  SKIP_EMAIL_VALIDATION = env_flag("NO_EMAILS")
  validates :email, uniqueness: true

  belongs_to :device, dependent: :destroy

  devise :database_authenticatable
  devise :trackable

  # http://stackoverflow.com/a/5127684/1064917
  before_validation :set_defaults

  def self.try_auth(email, password)
    user = User.where(email: email).first
    user && user.valid_password?(password) ? yield(user) : yield(nil)
  end

  def set_defaults
    self.confirmation_token || self.reset_confirmation_token
  end

  def reset_confirmation_token
    self.confirmation_token = SecureRandom.uuid
  end

  def must_consent?
    ENFORCE_TOS && !agreed_to_terms_at
  end

  def require_consent!
    raise Errors::LegalConsent if must_consent?

    self
  end

  def verified?
    SKIP_EMAIL_VALIDATION ? true : !!confirmed_at
  end

  def update_tracked_fields!(request)
    return if FbosDetector.is_fbos_ua?(request)
    # JWT reads sign in on every request. Keep both timestamps current for
    # inactivity checks, then skip repeated writes from the same client.
    return if request.get? && request.authorization.present? &&
              current_sign_in_ip == request.remote_ip &&
              current_sign_in_at&.after?(1.minute.ago) &&
              last_sign_in_at&.after?(1.day.ago)

    super
  end

  def self.refresh_everyones_ui
    msg = {
      "type" => "reload",
      "commit" => (ENV["HEROKU_BUILD_COMMIT"] || "NONE").first(8),
    }

    Transport
      .current
      .raw_amqp_send(msg.to_json, Api::RmqUtilsController::PUBLIC_BROADCAST)
  end

  # The web app deletes account that go inactive for long periods.
  # It is called when the user logs in to the app.
  def reset_inactivity_tracking!
    update!(inactivity_warning_sent_at: nil)
  end

  def send_inactivity_warning
    User.transaction do
      update!(inactivity_warning_sent_at: Time.now)
      InactivityMailer.send_warning(self).deliver_later
      puts "INACTIVITY WARNING FOR #{email}" unless Rails.env.test?
    end
  end

  def reactivated?
    reload.last_sign_in_at > 3.months.ago
  end

  def halt_deactivation
    email = self.email
    puts "CANCEL DEACTIVATION FOR #{email}" unless Rails.env.test?
    update!(inactivity_warning_sent_at: nil)
  end

  def goodbye_forever
    email = self.email
    # Prevent double deletion / race conditions.
    update!(last_sign_in_at: Time.now, inactivity_warning_sent_at: nil)
    self.device.update!(mounted_tool_id: nil)
    self.device.folders.update_all(parent_id: nil)
    delay.destroy!
    puts "INACTIVITY DELETION FOR #{email}" unless Rails.env.test?
  end

  def deactivate_account
    User.transaction do
      if reactivated?
        halt_deactivation
      else
        goodbye_forever
      end
    end
  end
end
