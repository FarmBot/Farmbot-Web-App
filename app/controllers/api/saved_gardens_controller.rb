module Api
  class SavedGardensController < Api::AbstractController
    def index
      maybe_paginate current_device.saved_gardens
    end

    def create
      mutate SavedGardens::Create.run(raw_json, device: current_device)
    end

    def update
      mutate SavedGardens::Update.run(raw_json,
                                      saved_garden: garden,
                                      device: current_device)
    end

    def destroy
      AutoSyncBatchJob.transaction do
        garden.plant_templates.delete_all_and_sync(current_device)
        garden.destroy!
      end
      render json: ""
    end

    def snapshot
      mutate SavedGardens::Snapshot.run(raw_json, device: current_device)
    end

    def apply
      params = { garden: garden,
                 device: current_device,
                 destructive: (request.method == "POST") }
      mutate SavedGardens::Apply.run(params)
    end

    private

    def gardens
      @gardens ||= current_device.saved_gardens
    end

    def garden
      @garden ||= gardens.find(params.expect(:id))
    end
  end
end
