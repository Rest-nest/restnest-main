import React from 'react';

interface SmartImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  eager?: boolean;
}

export const SmartImage = React.forwardRef<HTMLImageElement, SmartImageProps>(
  ({ eager = false, alt = '', ...props }, ref) => (
    <img
      ref={ref}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : 'low'}
      {...props}
    />
  )
);

SmartImage.displayName = 'SmartImage';
