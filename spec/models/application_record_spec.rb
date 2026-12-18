require "spec_helper"

describe ApplicationRecord do
  let(:regimen) { FactoryBot.create(:regimen) }

  describe ".auto_sync_debounce" do
    it "broadcasts the completed changes once and returns the record" do
      expect(regimen).to receive(:broadcast!).once.and_call_original

      result = Regimen.auto_sync_debounce do
        regimen.update!(name: "Changed")
        expect(Regimen.auto_sync_paused).to be(true)
        regimen
      end

      expect(result).to eq(regimen)
      expect(regimen.reload.name).to eq("Changed")
      expect(Regimen.auto_sync_paused).to be_falsey
    end

    it "restores broadcasts after the operation raises" do
      record = regimen
      expect do
        Regimen.auto_sync_debounce { raise "Operation failed" }
      end.to raise_error(RuntimeError, "Operation failed")

      expect(Regimen.auto_sync_paused).to be_falsey
      expect(record).to receive(:broadcast!).once.and_call_original
      record.update!(name: "Recovered")
    end

    it "restores the pause state if updating the timestamp fails" do
      allow(regimen).to receive(:update!).and_raise(ActiveRecord::RecordInvalid.new(regimen))
      expect(regimen).not_to receive(:broadcast!)

      expect do
        Regimen.auto_sync_debounce { regimen }
      end.to raise_error(ActiveRecord::RecordInvalid)

      expect(Regimen.auto_sync_paused).to be_falsey
    end

    it "keeps automatic broadcasts paused after a nested operation completes" do
      expect(regimen).to receive(:broadcast!).twice.and_call_original

      Regimen.auto_sync_debounce do
        Regimen.auto_sync_debounce do
          regimen.update!(name: "Nested change")
          regimen
        end
        expect(Regimen.auto_sync_paused).to be(true)
        regimen.update!(color: "red")
        regimen
      end

      expect(Regimen.auto_sync_paused).to be_falsey
    end

    it "preserves the outer pause when a nested operation fails" do
      expect(regimen).to receive(:broadcast!).once.and_call_original

      Regimen.auto_sync_debounce do
        expect do
          Regimen.auto_sync_debounce { raise "Nested failure" }
        end.to raise_error(RuntimeError, "Nested failure")
        expect(Regimen.auto_sync_paused).to be(true)
        regimen
      end

      expect(Regimen.auto_sync_paused).to be_falsey
    end

    it "does not pause other models or concurrent threads" do
      record = regimen

      Regimen.auto_sync_debounce do
        expect(Regimen.auto_sync_paused).to be(true)
        expect(PointGroup.auto_sync_paused).to be_falsey
        expect(Thread.new { Regimen.auto_sync_paused }.value).to be_falsey
        expect(Regimen.auto_sync_paused).to be(true)
        record
      end
    end
  end
end
