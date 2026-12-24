require "spec_helper"

describe DashboardController do
  include Devise::Test::ControllerHelpers
  let(:user) { FactoryBot.create(:user, confirmed_at: nil) }

  describe "dashboard endpoint" do
    it "maps js assets to flattened entry names" do
      expect(DashboardController::JS_OUTPUTS.fetch(:main_app))
        .to eq("/assets/dist/main_app-index.js")
      expect(DashboardController::JS_OUTPUTS.fetch(:front_page))
        .to eq("/assets/dist/front_page-index.js")
    end

    it "keeps root entry names flat" do
      expect(DashboardController.js_output_file("/index.tsx"))
        .to eq("index.js")
    end

    it "versions the development script by its local build time" do
      allow(Rails.env).to receive(:development?).and_return(true)
      Dir.mktmpdir do |dir|
        allow(Rails).to receive(:public_path).and_return(Pathname.new(dir))
        file = Rails.public_path.join("assets/dist/main_app-index.js")
        file.dirname.mkpath
        file.write("export {}")
        get :main_app
        expect(controller.view_assigns["js_assets"]).to eq([
          "/assets/dist/main_app-index.js#{DashboardController::CACHE_BUST_STRING}&mtime=#{file.mtime.to_f}",
        ])
      end
    end

    it "renders the terms of service" do
      get :tos_update
      expect(response.status).to eq(200)
    end

    it "renders the os download page" do
      get :os_download
      expect(response.status).to eq(200)
    end

    it "renders the front page" do
      get :front_page
      expect(response.status).to eq(200)
    end

    it "returns error on invalid path" do
      expect { get :main_app, params: { path: "nope.jpg" } }.to raise_error(ActionController::RoutingError)
    end

    it "receives CSP violation reports: success" do
      json_payload = { "csp-report" => { "blocked-uri" => "http://malicious.com" } }
      expect(Rollbar).to receive(:info).with("CSP Violation Report", json_payload)
      post :csp_reports, body: json_payload.to_json, params: { format: :json }
      expect(response).to have_http_status(:no_content)
    end

    it "receives CSP violation reports: JSON parse error" do
      malformed_json = "{ this is not valid json"
      expect(Rollbar).to receive(:info).with(
        "CSP Violation Report",
        hash_including(
          error: "CSP report parse error",
          exception: kind_of(String),
          raw: malformed_json
        )
      )
      post :csp_reports, body: malformed_json
      expect(response).to have_http_status(:no_content)
    end

    it "receives CSP violation reports: empty body" do
      expect(Rollbar).to receive(:info).with(
        "CSP Violation Report",
        hash_including(
          error: "CSP report parse error",
          exception: kind_of(String),
          raw: ""
        )
      )
      post :csp_reports, body: ""
      expect(response).to have_http_status(:no_content)
    end

    it "creates a new user" do
      params = { token: user.confirmation_token }
      expect(user.confirmed_at).to eq(nil)
      get :confirmation_page, params: params
      user.reload
      expect(user.confirmation_token).to be
      expect(user.confirmed_at).to be
      expect(user.confirmed_at - Time.now).to be < 3
    end

    it "verifies email changes" do
      email = "foo@bar.com"
      user.update!(unconfirmed_email: "foo@bar.com")
      params = { token: user.confirmation_token }
      get :confirmation_page, params: params
      expect(user.reload.unconfirmed_email).to be nil
      expect(user.email).to eq email
    end

    it "handles self hosted image uploads" do
      key = "fake_key"
      params = {
        key: key,
        file: "fake_file",
        signature: Image.direct_upload_token(key),
      }
      be_mocked = receive(:self_hosted_image_upload)
                    .with(key: key, file: "fake_file")
                    .and_return({ something: "testing" })
      expect(Image).to(be_mocked)
      post :direct_upload, params: params
      expect(response.status).to eq(200)
    end

    it "rejects unsigned self hosted image uploads" do
      expect(Image).not_to receive(:self_hosted_image_upload)
      post :direct_upload, params: { key: "fake_key", file: "fake_file" }
      expect(response.status).to eq(401)
    end

    it "rejects signatures for a different upload key" do
      signature = Image.direct_upload_token("different_key")
      expect(Image).not_to receive(:self_hosted_image_upload)
      post :direct_upload, params: {
        key: "fake_key",
        file: "fake_file",
        signature: signature,
      }
      expect(response.status).to eq(401)
    end

    it "rejects oversized images" do
      key = "fake_key"
      allow(Image).to receive(:self_hosted_image_upload)
        .and_raise(Image::DirectUploadTooLarge)
      post :direct_upload, params: {
        key: key,
        file: "fake_file",
        signature: Image.direct_upload_token(key),
      }
      expect(response.status).to eq(413)
    end

    it "rejects files that are not JPEG images" do
      key = "fake_key"
      allow(Image).to receive(:self_hosted_image_upload)
        .and_raise(Image::InvalidDirectUploadImage)
      post :direct_upload, params: {
        key: key,
        file: "fake_file",
        signature: Image.direct_upload_token(key),
      }
      expect(response.status).to eq(415)
    end

    it "serves direct uploads as JPEG images" do
      filename = SecureRandom.uuid
      path = Image.direct_upload_path("#{filename}.jpg")
      FileUtils.mkdir_p(path.dirname)
      FileUtils.cp(Rails.root.join("public", "plant.jpg"), path)

      begin
        get :direct_upload_file, params: { filename: filename }
        expect(response.status).to eq(200)
        expect(response.media_type).to eq("image/jpeg")
        expect(response.headers["X-Content-Type-Options"]).to eq("nosniff")
      ensure
        File.delete(path) if File.exist?(path)
      end
    end

    it "returns not found for missing direct uploads" do
      get :direct_upload_file, params: { filename: SecureRandom.uuid }
      expect(response.status).to eq(404)
    end
  end
end
