require "spec_helper"
require "open3"
require "tempfile"

describe "Translation validation" do
  def validate(contents)
    Tempfile.create(["language", ".json"]) do |file|
      file.write(contents)
      file.close
      output, status = Open3.capture2e(RbConfig.ruby, "scripts/check_translations.rb", file.path)
      expect(output).to include(file.path) unless status.success?
      status.success?
    end
  end

  it "accepts translated text" do
    expect(validate('{"Hello": "你好"}')).to be(true)
  end

  it "identifies the file containing malformed JSON" do
    expect(validate('{"Hello": }')).to be(false)
  end

  it "rejects conflicting translations of the same key" do
    expect(validate('{"Hello": "Hola", "Hello": "Buenas"}')).to be(false)
  end
end
