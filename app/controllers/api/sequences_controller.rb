module Api
  class SequencesController < Api::AbstractController
    include ActionController::Live

    before_action :clean_expired_farm_events, only: [:destroy]

    def index
      # Stream to reduce memory usage
      response.headers['Content-Type'] = 'application/json'
      response.headers['Cache-Control'] = 'no-cache'
      response.stream.write '['

      Sequences::Show.each(current_device.sequences).with_index do |sequence, index|
        # Append a comma for all but the first element to maintain valid JSON syntax
        response.stream.write ',' unless index.zero?
        response.stream.write sequence.to_json
      end

      response.stream.write ']'
    ensure
      response.stream.close
    end

    def show
      render json: Sequences::Show.run!(sequence: sequence)
    end

    def create
      mutate Sequences::Create.run(sequence_params, device: current_device)
    end

    def update
      mutate Sequences::Update.run(sequence_params,
                                   device: current_device,
                                   sequence: sequence)
    end

    def destroy
      # Guard the dependency check against concurrent regimen assignments.
      result = Sequence.transaction do
        target = current_device.sequences.lock.find(params.expect(:id))
        Sequences::Destroy.run(sequence: target, device: current_device)
      end
      mutate result
    end

    # Share your sequence with other people
    # POST /sequences/:id/publish
    def publish
      # Validate and publish the same revision, even during concurrent edits.
      result = Sequence.transaction do
        target = current_device.sequences.lock.find(params.expect(:id))
        Sequences::Publish.run(copyright: params[:copyright],
                               sequence: target,
                               device: current_device)
      end
      mutate result
    end

    # Unlist your sequence.
    # POST /sequences/:id/unpublish
    def unpublish
      mutate Sequences::Unpublish.run(sequence: sequence, device: current_device)
    end

    # Install someone elses sequence.
    # post /sequences/:sequence_version_id/install
    def install
      mutate Sequences::Install.run(sequence_version: sequence_version,
                                    device: current_device)
    end

    # Upgrade a sequence that already uses a sequence version.
    # post /sequences/:id/upgrade/:sequence_version_id
    def upgrade
      mutate Sequences::Upgrade.run(sequence_version: sequence_version,
                                    sequence: sequence,
                                    device: current_device)
    end

    private

    def sequence_version
      @sequence_version ||= SequenceVersion.find(params.expect(:sequence_version_id))
    end

    def sequence_params
      @sequence_params ||= raw_json[:sequence] || raw_json || {}
    end

    # Retrieve a single sequence record directly associated with the current device
    def sequence
      @sequence ||= current_device.sequences.find(params.expect(:id))
    end
  end
end
