require 'json'
require 'nokogiri'

RSpec.describe "layouts/dashboard.html.erb", type: :view do
  before do
    allow(view).to receive(:render).and_call_original
    allow(view).to receive(:render).with("addons").and_return("")
    assign(:css_assets, [])
    assign(:js_assets, [])
    assign(:global_config, '{}')
    allow(view).to receive(:content_for?).with(:head).and_return(false)
    allow(view).to receive(:content_for).with(:head).and_return("")
    allow(view).to receive(:stylesheet_link_tag).and_return("")
    allow(view).to receive(:javascript_include_tag).and_return("")
  end

  def render_with_api_host(api_host)
    stub_const('ENV', ENV.to_hash.merge('API_HOST' => api_host))
    render template: "layouts/dashboard"
  end

  def font_stylesheets
    Nokogiri::HTML(rendered)
      .css('head link[rel="stylesheet"][href^="https://fonts.googleapis.com/"]')
  end

  it "requests both font families with the dashboard stylesheets" do
    assign(:css_assets, ["/assets/dist/css/_index.css"])
    render_with_api_host("localhost")
    expect(font_stylesheets.size).to eq(1)
    query = Rack::Utils.parse_query(URI(font_stylesheets.first["href"]).query)
    expect(query["family"].split("|")).to contain_exactly(
      "Cabin:400,400italic,700,700italic,100,100italic",
      "Inknut Antiqua:400,400italic,700,700italic,100,100italic"
    )
    expect(query["display"]).to eq("swap")
  end

  it "skips web fonts on pages without app stylesheets" do
    render_with_api_host("localhost")
    expect(font_stylesheets).to be_empty
  end

  def manifest_href_from_rendered_html
    Nokogiri::HTML(rendered)
      .at_css('link[rel="manifest"]')
      &.[]('href')
  end

  def read_manifest_from_rendered_html
    href = manifest_href_from_rendered_html
    raise "Manifest link not found in rendered HTML" unless href
    manifest_path = Rails.root.join("public", href.delete_prefix("/"))
    JSON.parse(File.read(manifest_path))
  end

  [
    { host: "my.farm.bot",      name: "FarmBot",          icon: "pwa_icon_production.png" },
    { host: "staging.farm.bot", name: "FarmBot Staging",  icon: "pwa_icon_staging.png"   },
    { host: "localhost",        name: "FarmBot Local",    icon: "pwa_icon_local.png"     }
  ].each do |cfg|
    it "includes correct manifest for #{cfg[:host]}" do
      render_with_api_host(cfg[:host])
      manifest = read_manifest_from_rendered_html
      expect(manifest["name"]).to eq(cfg[:name])
      expect(manifest["icons"][0]["src"]).to include(cfg[:icon])
    end
  end

  [
    { template: "layouts/dashboard" },
    { partial: "dashboard/common_assets" },
  ].each do |render_options|
    describe "asset live reload in #{render_options.values.first}" do
      [
        [nil, true],
        ["TRUE", true],
        ["true", true],
        ["TrUe", true],
        [" TRUE ", true],
        ["FALSE", false],
        ["false", false],
        ["1", false],
        ["0", false],
        ["yes", false],
        ["y", false],
        ["on", false],
        ["off", false],
        ["", false],
        ["  ", false],
      ].each do |value, enabled|
        it "renders the expected reload script for #{value.inspect}" do
          allow(Rails.env).to receive(:development?).and_return(true)
          ClimateControl.modify(ASSET_LIVERELOAD: value) do
            render render_options
            expect(rendered.include?("new WebSocket")).to eq(enabled)
          end
        end
      end

      it "does not render the reload script outside development" do
        allow(Rails.env).to receive(:development?).and_return(false)
        ClimateControl.modify(ASSET_LIVERELOAD: "TRUE") do
          render render_options
          expect(rendered).not_to include("new WebSocket")
        end
      end
    end
  end
end
