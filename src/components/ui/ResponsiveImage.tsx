"use client";

import { useEffect, useState } from "react";
import Image, { type ImageProps } from "next/image";
import { canOptimizePortfolioImage, initialImageState, scheduleImageRecovery, transitionImageState } from "@/lib/imageRecovery";

type ResponsiveImageProps = Omit<
  ImageProps,
  "src" | "alt" | "width" | "height" | "loader" | "unoptimized"
> & {
  src: string;
  alt: string;
  width?: number;
  height?: number;
};

const FALLBACK_IMAGE = "/assets/image-unavailable.svg";

function ImageWithFallback({
  src,
  alt,
  width = 800,
  height = 600,
  sizes = "(max-width: 768px) 100vw, 50vw",
  fill,
  onError,
  ...props
}: ResponsiveImageProps) {
  const [state, setState] = useState(() => initialImageState(
    canOptimizePortfolioImage(src, process.env.NEXT_PUBLIC_SUPABASE_URL),
  ));
  const failed = state.stage === "fallback";

  useEffect(() => {
    if (!failed || state.recoveryUsed) return;
    // Une seule récupération par source, même si le remplacement échoue aussi.
    const recover = () => setState((current) => transitionImageState(current, "recover"));
    return scheduleImageRecovery(recover);
  }, [failed, state.recoveryUsed]);

  return (
    <Image
      {...props}
      key={`${state.stage}:${state.recoveryUsed}`}
      data-image-state={state.stage}
      src={failed ? FALLBACK_IMAGE : src}
      alt={failed && alt ? `${alt} — image temporairement indisponible` : alt}
      fill={fill}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      sizes={sizes}
      unoptimized={state.stage !== "optimized"}
      onError={(event) => {
        setState((current) => transitionImageState(current, "error"));
        onError?.(event);
      }}
    />
  );
}

export default function ResponsiveImage(props: ResponsiveImageProps) {
  return <ImageWithFallback key={props.src} {...props} />;
}
