module Api
  class RegimensController < Api::AbstractController
    before_action :clean_expired_farm_events, only: [:destroy]

    def index
      maybe_paginate your_regimens
    end

    def show
      render json: the_regimen
    end

    def create
      mutate Regimens::Create.run(raw_json, regimen_params)
    end

    def update
      mutate Regimens::Update.run(raw_json, regimen_params, regimen: the_regimen)
    end

    def destroy
      result = Regimen.transaction do
        target = current_device.regimens.lock.find(params.expect(:id))
        Regimens::Destroy.run(regimen: target, device: current_device)
      end
      mutate result
    end

    private

    def the_regimen
      current_device.regimens.find(params.expect(:id))
    end

    def your_regimens
      Regimen
        .includes(:farm_events, :regimen_items)
        .where(regimen_params)
    end

    def regimen_params
      { device: current_device }
    end
  end
end
