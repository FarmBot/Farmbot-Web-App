class CreatePasswordResetRedemptions < ActiveRecord::Migration[8.1]
  def up
    create_table :password_reset_redemptions, id: :string, primary_key: :jti
  end

  def down
    drop_table :password_reset_redemptions
  end
end
