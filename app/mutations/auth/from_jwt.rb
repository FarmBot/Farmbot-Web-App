module Auth
  class FromJwt < Mutations::Command
    required { string :jwt }

    def execute
      claims = SessionToken.decode!(just_the_token).unencoded
      device_id = claims["bot"].to_s[/\Adevice_(\d+)\z/, 1]
      return add_error :jwt, :decode_error, Auth::ReloadToken::BAD_SUB unless device_id

      issuance = TokenIssuance.where(jti: claims["jti"], device_id: device_id)
                              .where("exp > ?", Time.now.to_i)
      user = User.where(device_id: issuance.select(:device_id)).find(claims["sub"])
      RequestStore.store[:jwt] = claims.deep_symbolize_keys
      Device.current = user.device
      user
    rescue JWT::DecodeError, ActiveRecord::RecordNotFound
      add_error :jwt, :decode_error, Auth::ReloadToken::BAD_SUB
    end

    def just_the_token
      # Token auth requires the `authorization` header to be in the format of:
      # "Authorization: Bearer <INSERT_TOKEN_HERE>"
      # This helper method strips out the use "Bearer " text from a token, if it
      # managed to sneak in.
      jwt.split.last
    end
  end
end
