import React from "react";
import { ImageFlipperProps, ImageSize, PlaceholderImgProps } from "./interfaces";
import { Content, Actions } from "../../constants";
import { t } from "../../i18next_wrapper";
import { FlipperImage } from "./flipper_image";
import { selectImage, setShownMapImages } from "./actions";
import { TaggedImage } from "farmbot";
import { UUID } from "../../resources/interfaces";

export const PLACEHOLDER_FARMBOT = "/placeholder_farmbot.jpg";
export const PLACEHOLDER_FARMBOT_DARK = "/placeholder_farmbot_dark.jpg";

export const getIndexOfUuid = (images: TaggedImage[], uuid: UUID | undefined) =>
  uuid ? images.findIndex(x => x.uuid === uuid) : 0;

export const selectNextImage = (images: TaggedImage[], index: number) =>
  (dispatch: Function) => {
    const nextImage = images[index];
    dispatch(selectImage(nextImage?.uuid));
    dispatch(setShownMapImages(nextImage));
  };

/** Placeholder image with text overlay. */
export const PlaceholderImg = (props: PlaceholderImgProps) =>
  <div className={"no-flipper-image-container"}>
    <p>{t(props.textOverlay)}</p>
    <img className={"image-flipper-image placeholder"}
      src={props.dark ? PLACEHOLDER_FARMBOT_DARK : PLACEHOLDER_FARMBOT}
      width={props.width} height={props.height} />
  </div>;

export class ImageFlipper extends React.Component<ImageFlipperProps> {

  onImageLoad = (size: ImageSize) => {
    const { width, height } = this.props.currentImageSize;
    if (width !== size.width || height !== size.height) {
      this.props.dispatch({ type: Actions.SET_IMAGE_SIZE, payload: size });
    }
  };

  go = (increment: -1 | 1) => () => {
    const { images, currentImage, flipActionOverride, dispatch } = this.props;
    const nextIndex = getIndexOfUuid(images, currentImage?.uuid) + increment;
    if (images[nextIndex]) {
      flipActionOverride
        ? flipActionOverride(nextIndex)
        : dispatch(selectNextImage(images, nextIndex));
    }
  };

  render() {
    const { images, currentImage } = this.props;
    const index = getIndexOfUuid(images, currentImage?.uuid);
    const nearby = this.props.preload && currentImage && index >= 0
      ? [1, -1, 2, -2].map(offset => images[index + offset])
        .filter(image => image?.body.attachment_processed_at)
      : [];
    const dark = this.props.id === "fullscreen-flipper";
    return <div className={`image-flipper ${this.props.id}`} id={this.props.id}
      onKeyDown={e => {
        if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
          this.go(e.key == "ArrowLeft" ? 1 : -1)();
          if (this.props.stopKeyDownPropagation) {
            e.stopPropagation();
          }
        }
      }}>
      {currentImage && images.length > 0
        ? [currentImage, ...nearby].map(image => <FlipperImage
          key={image.uuid}
          hidden={image.uuid !== currentImage.uuid}
          crop={this.props.crop}
          transformImage={this.props.transformImage}
          dispatch={this.props.dispatch}
          getConfigValue={this.props.getConfigValue}
          flipperId={this.props.id}
          env={this.props.env}
          target={this.props.target}
          hover={this.props.hover}
          onImageLoad={this.onImageLoad}
          dark={dark}
          image={image} />)
        : <PlaceholderImg textOverlay={Content.NO_IMAGES_YET}
          dark={dark} />}
      {index < images.length - 1 &&
        <button
          onClick={this.go(1)}
          autoFocus={this.props.autoFocus}
          title={t("previous image")}
          className="image-flipper-left fb-button">
          <i className={"fa fa-chevron-left"} />
        </button>}
      {index > 0 &&
        <button
          onClick={this.go(-1)}
          title={t("next image")}
          className="image-flipper-right fb-button">
          <i className={"fa fa-chevron-right"} />
        </button>}
    </div>;
  }
}
