# Api::DevicesController is the RESTful endpoint for managing device related
# settings. Consumed by the Angular SPA on the front end.
module Api
  class DevicesController < Api::AbstractController
    cattr_accessor :send_emails
    self.send_emails = !User.env_flag("NO_EMAILS")

    # GET /api/device
    def show
      render json: current_device
    end

    # Keep large collections independent so they can download in parallel.
    def bootstrap
      device = current_device
      resources = {
        User: device.users,
        Device: device,
        FirmwareConfig: device.firmware_config,
        FarmwareEnv: device.farmware_envs,
        FarmwareInstallation: device.farmware_installations,
        WebAppConfig: device.web_app_config,
        SavedGarden: device.saved_gardens,
        Curve: device.curves,
        Peripheral: device.peripherals,
        Sensor: device.sensors,
        Tool: Tool.outer_join_slots(device.id),
        Alert: device.alerts,
        Folder: device.folders,
        WebcamFeed: device.webcam_feeds,
        WizardStepResult: device.wizard_step_results,
      }
      render json: resources.transform_values { |resource|
        resource.respond_to?(:to_ary) ? resource.map(&:force_serialization) : resource.force_serialization
      }
    end

    # PATCH/PUT /api/device
    def update
      mutate Devices::Update.run(raw_json, device: current_device)
    end

    def dump
      send_emails ? email_data_dump : store_data_dump
    end

    def sync
      mutate Devices::Sync.run(device: current_device)
    end

    def seed
      mutate Devices::CreateSeedData.run raw_json, device: current_device
    end

    def reset
      mutate Devices::Reset.run(raw_json, device: current_device)
    end

    private

    # Store the JSON on the local filesystem for self hosted users that don't
    # have email set up.
    #
    # Q: Why not just return JSON all the time instead of emailing?
    #
    # A: Querying and serializing every single resource a device has is
    #    expensive. Slow requests will bog down requests for all users.
    #    If the server has email enabled, it's better to do the work in a
    #    background process.
    def store_data_dump
      mutate Devices::Dump.run(device: current_device)
    end

    def email_data_dump
      DataDumpMailer.email_json_dump(current_device).deliver_later
      render json: nil, status: 202 # "Accepted"
    end
  end
end
