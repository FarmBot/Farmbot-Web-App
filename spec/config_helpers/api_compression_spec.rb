require "spec_helper"

RSpec.describe "API response compression", type: :request do
  let(:user) { FactoryBot.create(:user) }
  let(:headers) { { "Authorization" => "Bearer #{SessionToken.issue_to(user).encoded}" } }
  let(:gzip) { headers.merge("Accept-Encoding" => "gzip, deflate, br") }

  it "negotiates gzip and preserves the complete collection" do
    FactoryBot.create(:plant, device: user.device)
    get "/api/points", headers: headers
    expect(response.headers["Content-Encoding"]).to be_nil
    expect(response.headers["Vary"]).to include("Accept-Encoding")
    plain = response.body

    get "/api/points", headers: gzip
    expect(response.headers["Content-Encoding"]).to eq("gzip")
    expect(Zlib.gunzip(response.body)).to eq(plain.b)

    head "/api/points", headers: gzip
    expect(response.headers["Content-Encoding"]).to eq("gzip")
    expect(response.body).to be_empty

    get "/api/points", headers: gzip.merge("If-None-Match" => response.headers.fetch("ETag"))
    expect(response).to have_http_status(:not_modified)
    expect(response.body).to be_empty
    expect(response.headers["Vary"]).to include("Accept-Encoding")
  end

  it "delivers streamed sequences as valid JSON" do
    sequence = FakeSequence.create(device: user.device)
    get "/api/sequences", headers: gzip
    expect(JSON.parse(Zlib.gunzip(response.body)).pluck("id")).to eq([sequence.id])
  end

  it "leaves individual resources uncompressed" do
    get "/api/device", headers: gzip
    expect(response).to have_http_status(:ok)
    expect(response.headers["Content-Encoding"]).to be_nil
  end
end
