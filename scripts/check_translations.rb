require "json"

ARGV.each do |path|
  JSON.parse(File.read(path), allow_duplicate_key: false)
rescue JSON::ParserError => error
  abort "#{path}: #{error.message}"
end
