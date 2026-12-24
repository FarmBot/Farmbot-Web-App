module Users
  class CreateDemo < Mutations::Command
    required do
      string :secret
      string :product_line
    end

    optional do
      boolean :force_fallback_install, default: false
    end

    def execute
      self.delay.doing_it_asap
      {}
    end

    def doing_it_asap
      create_user
      update_fields
      seed_user
      broadcast_the_token
    end

    private

    def email
      @email ||= ["guest_",
                  SecureRandom.alphanumeric.downcase,
                  "@farmbot.guest"].join
    end

    def user
      @user ||= User.find_by!(email: email)
    end

    def create_user
      Users::Create.run!(name: "Guest",
                         email: email,
                         password: secret,
                         password_confirmation: secret,
                         agree_to_terms: true,
                         skip_email: true)
    end

    def update_fields
      user.update!(confirmed_at: Time.now)
    end

    def seed_user
      # The first client downloads a complete snapshot after receiving its token.
      previous = RequestStore.store[:provisioning_device_id]
      RequestStore.store[:provisioning_device_id] = user.device_id
      Devices::CreateSeedDataInline.run!(
        device: user.device,
        product_line: product_line,
        demo: true,
        force_fallback_install: force_fallback_install,
      )
    ensure
      RequestStore.store[:provisioning_device_id] = previous
    end

    def broadcast_the_token
      Transport.current.send_demo_token_to(user, secret)
    end
  end
end
