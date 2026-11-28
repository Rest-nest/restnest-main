// Map CSS styles - modular and maintainable

export const mapStyles = `
  /* ========================================
     Container Styles
     ======================================== */
  .properties-map-container {
    position: relative;
    background: #1a1a1a;
    border: 1px solid rgba(201, 169, 97, 0.3);
    border-radius: 8px;
    overflow: hidden;
    transition: height 0.4s cubic-bezier(0.4, 0, 0.2, 1);
    height: 450px;
  }

  .properties-map-container.expanded {
    height: 650px;
  }

  /* ========================================
     Header Styles
     ======================================== */
  .map-header {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 10;
    background: linear-gradient(to bottom, rgba(26, 26, 26, 0.95) 0%, rgba(26, 26, 26, 0.7) 70%, transparent 100%);
    padding: 16px 20px 32px;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    pointer-events: none;
  }

  .map-header > * {
    pointer-events: auto;
  }

  .map-header-content {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .map-title {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #C9A961;
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.1em;
  }

  .map-title svg {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
  }

  .map-count {
    color: rgba(255, 255, 255, 0.5);
    font-size: 12px;
    padding-left: 26px;
  }

  /* ========================================
     Expand Button
     ======================================== */
  .expand-btn {
    background: rgba(0, 0, 0, 0.6);
    border: 1px solid rgba(201, 169, 97, 0.3);
    border-radius: 6px;
    color: #C9A961;
    padding: 10px;
    cursor: pointer;
    transition: all 0.25s ease;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .expand-btn:hover {
    background: rgba(201, 169, 97, 0.2);
    border-color: #C9A961;
    transform: scale(1.05);
  }

  .expand-btn:active {
    transform: scale(0.98);
  }

  .expand-btn svg {
    width: 18px;
    height: 18px;
  }

  /* ========================================
     Map Element
     ======================================== */
  .map-element {
    width: 100%;
    height: 100%;
  }

  /* ========================================
     Loading State
     ======================================== */
  .map-loading {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    background: #1a1a1a;
    color: rgba(255, 255, 255, 0.6);
    font-size: 13px;
    z-index: 5;
    transition: opacity 0.5s ease;
  }

  .map-loading.loaded {
    opacity: 0;
    pointer-events: none;
  }

  .loading-spinner {
    width: 36px;
    height: 36px;
    border: 2px solid rgba(201, 169, 97, 0.2);
    border-top-color: #C9A961;
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  /* ========================================
     Error State
     ======================================== */
  .map-error {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: #1a1a1a;
    padding: 20px;
    text-align: center;
  }

  .map-error svg {
    width: 48px;
    height: 48px;
    color: rgba(201, 169, 97, 0.5);
    margin-bottom: 16px;
  }

  .map-error p {
    color: rgba(255, 255, 255, 0.6);
    font-size: 14px;
    margin: 0;
  }

  /* ========================================
     Legend
     ======================================== */
  .map-legend {
    position: absolute;
    bottom: 16px;
    right: 16px;
    z-index: 10;
    background: rgba(0, 0, 0, 0.75);
    backdrop-filter: blur(8px);
    padding: 10px 14px;
    border: 1px solid rgba(201, 169, 97, 0.25);
    border-radius: 6px;
    display: flex;
    align-items: center;
  }

  .legend-item {
    display: flex;
    align-items: center;
    gap: 8px;
    color: rgba(255, 255, 255, 0.6);
    font-size: 11px;
  }

  .legend-marker {
    width: 12px;
    height: 12px;
    background: #C9A961;
    border-radius: 50%;
    border: 2px solid #1a1a1a;
    flex-shrink: 0;
  }

  /* ========================================
     Google Maps InfoWindow Overrides
     ======================================== */
  .gm-style-iw {
    padding: 0 !important;
    border-radius: 12px !important;
    overflow: visible !important;
    animation: popupFadeIn 0.3s ease-out !important;
  }

  @keyframes popupFadeIn {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.95);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  .gm-style-iw-d {
    overflow: visible !important;
    max-height: none !important;
  }

  .gm-style-iw-c {
    padding: 0 !important;
    border-radius: 12px !important;
    background: transparent !important;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6) !important;
    max-height: none !important;
    overflow: visible !important;
  }

  .gm-style-iw-chr {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 10;
  }

  .gm-style-iw-tc::after {
    background: #1a1a1a !important;
  }

  .gm-style-iw-t::after {
    background: linear-gradient(45deg, #1a1a1a 50%, transparent 50%) !important;
  }

  /* Close button */
  .gm-ui-hover-effect {
    top: 8px !important;
    right: 8px !important;
    opacity: 1 !important;
    transition: all 0.2s ease !important;
    background: rgba(0, 0, 0, 0.6) !important;
    border-radius: 50% !important;
    width: 30px !important;
    height: 30px !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
  }

  .gm-ui-hover-effect:hover {
    background: rgba(0, 0, 0, 0.8) !important;
    transform: scale(1.1);
  }

  .gm-ui-hover-effect > span {
    background-color: white !important;
    width: 14px !important;
    height: 14px !important;
    margin: 0 !important;
  }

  /* ========================================
     Popup Card
     ======================================== */
  .map-popup {
    width: 300px;
    background: linear-gradient(180deg, #1a1a1a 0%, #222 100%);
    overflow: hidden;
    border-radius: 12px;
  }

  .popup-image-wrapper {
    position: relative;
    overflow: hidden;
  }

  .popup-image {
    width: 100%;
    height: 160px;
    object-fit: cover;
    transition: transform 0.4s ease;
    display: block;
  }

  .map-popup:hover .popup-image {
    transform: scale(1.05);
  }

  .popup-image-overlay {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    height: 60px;
    background: linear-gradient(transparent, rgba(26, 26, 26, 0.9));
    pointer-events: none;
  }

  .popup-content {
    padding: 16px 18px 18px;
  }

  .popup-title {
    font-size: 17px;
    font-weight: 600;
    color: white;
    margin: 0 0 6px 0;
    font-family: 'Montserrat', sans-serif;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .popup-location {
    font-size: 12px;
    color: #C9A961;
    margin: 0 0 14px 0;
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 500;
    letter-spacing: 0.02em;
  }

  .popup-location::before {
    content: '';
    display: inline-block;
    width: 5px;
    height: 5px;
    background: #C9A961;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .popup-divider {
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba(201, 169, 97, 0.3), transparent);
    margin-bottom: 14px;
  }

  .popup-details {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.6);
    margin-bottom: 14px;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .popup-details .separator {
    color: rgba(201, 169, 97, 0.5);
    font-size: 6px;
  }

  .popup-price {
    font-size: 22px;
    font-weight: 700;
    color: #C9A961;
    margin-bottom: 14px;
    font-family: 'Montserrat', sans-serif;
    letter-spacing: -0.02em;
  }

  .popup-price span {
    font-size: 13px;
    font-weight: 400;
    color: rgba(255, 255, 255, 0.5);
  }

  .popup-link {
    display: block;
    text-align: center;
    background: linear-gradient(135deg, #C9A961 0%, #b8954d 100%);
    color: #000;
    padding: 12px 16px;
    text-decoration: none;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    font-family: 'Montserrat', sans-serif;
    border-radius: 6px;
    box-shadow: 0 2px 8px rgba(201, 169, 97, 0.2);
  }

  .popup-link:hover {
    background: linear-gradient(135deg, #d4b36a 0%, #C9A961 100%);
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(201, 169, 97, 0.4);
  }

  .popup-link:active {
    transform: translateY(0);
  }

  /* ========================================
     Zoom Controls
     ======================================== */
  .gmnoprint[style*="left"] {
    left: 16px !important;
    bottom: 60px !important;
  }

  .gmnoprint > div {
    background: rgba(0, 0, 0, 0.75) !important;
    backdrop-filter: blur(8px) !important;
    border: 1px solid rgba(201, 169, 97, 0.3) !important;
    border-radius: 6px !important;
    overflow: hidden !important;
  }

  .gmnoprint button {
    background: transparent !important;
    transition: background 0.2s ease !important;
  }

  .gmnoprint button:hover {
    background: rgba(201, 169, 97, 0.2) !important;
  }

  .gmnoprint button img {
    filter: invert(1) !important;
  }

  /* Hide Google logo and terms (optional) */
  .gm-style-cc,
  .gmnoprint:not([style*="left"]) {
    display: none !important;
  }

  /* ========================================
     Responsive Styles
     ======================================== */
  @media (max-width: 1024px) {
    .properties-map-container {
      height: 400px;
    }
    .properties-map-container.expanded {
      height: 600px;
    }
  }

  @media (max-width: 768px) {
    .properties-map-container {
      height: 350px;
      border-radius: 0;
      border-left: none;
      border-right: none;
    }

    .properties-map-container.expanded {
      height: 500px;
    }

    .map-header {
      padding: 12px 16px 28px;
    }

    .map-title {
      font-size: 11px;
    }

    .map-count {
      font-size: 11px;
      padding-left: 24px;
    }

    .expand-btn {
      padding: 8px;
    }

    .map-legend {
      bottom: 12px;
      right: 12px;
      padding: 8px 12px;
    }

    .legend-item {
      font-size: 10px;
    }

    .map-popup {
      width: 260px;
    }

    .popup-image {
      height: 140px;
    }

    .popup-content {
      padding: 14px 16px 16px;
    }

    .popup-title {
      font-size: 15px;
    }

    .popup-price {
      font-size: 20px;
    }

    .popup-link {
      padding: 10px 14px;
      font-size: 10px;
    }

    .gmnoprint[style*="left"] {
      left: 12px !important;
      bottom: 50px !important;
    }
  }

  @media (max-width: 480px) {
    .properties-map-container {
      height: 300px;
    }

    .properties-map-container.expanded {
      height: 450px;
    }

    .map-header {
      padding: 10px 12px 24px;
    }

    .map-title span {
      display: none;
    }

    .map-count {
      padding-left: 0;
    }

    .map-legend {
      display: none;
    }

    .map-popup {
      width: 240px;
    }

    .popup-image {
      height: 120px;
    }

    .popup-content {
      padding: 12px 14px 14px;
    }

    .popup-title {
      font-size: 14px;
    }

    .popup-location {
      font-size: 11px;
    }

    .popup-details {
      font-size: 11px;
    }

    .popup-price {
      font-size: 18px;
      margin-bottom: 12px;
    }

    .popup-link {
      padding: 10px 12px;
    }
  }

  /* ========================================
     Touch Device Optimizations
     ======================================== */
  @media (hover: none) {
    .expand-btn:hover {
      transform: none;
      background: rgba(0, 0, 0, 0.6);
    }

    .popup-link:hover {
      transform: none;
      box-shadow: 0 2px 8px rgba(201, 169, 97, 0.2);
    }

    .map-popup:hover .popup-image {
      transform: none;
    }

    .gm-ui-hover-effect:hover {
      transform: none;
    }

    .gmnoprint button:hover {
      background: transparent !important;
    }
  }

  /* ========================================
     Touch Target Improvements
     ======================================== */
  @media (pointer: coarse) {
    .expand-btn {
      min-width: 44px;
      min-height: 44px;
      padding: 10px;
    }

    .gm-ui-hover-effect {
      width: 36px !important;
      height: 36px !important;
      min-width: 44px !important;
      min-height: 44px !important;
    }

    .popup-link {
      padding: 14px 16px;
      min-height: 44px;
    }

    .gmnoprint button {
      min-width: 40px !important;
      min-height: 40px !important;
    }
  }

  /* ========================================
     Safe Area Support (Notched Devices)
     ======================================== */
  @supports (padding-bottom: env(safe-area-inset-bottom)) {
    .properties-map-container {
      padding-bottom: env(safe-area-inset-bottom);
    }

    .map-legend {
      bottom: calc(16px + env(safe-area-inset-bottom));
    }

    .gmnoprint[style*="left"] {
      bottom: calc(60px + env(safe-area-inset-bottom)) !important;
    }

    @media (max-width: 768px) {
      .map-legend {
        bottom: calc(12px + env(safe-area-inset-bottom));
      }

      .gmnoprint[style*="left"] {
        bottom: calc(50px + env(safe-area-inset-bottom)) !important;
      }
    }
  }

  /* ========================================
     Prevent Text Selection & Tap Highlight
     ======================================== */
  .properties-map-container {
    -webkit-user-select: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .expand-btn,
  .popup-link,
  .legend-item {
    -webkit-tap-highlight-color: transparent;
  }

  /* ========================================
     Google Maps Gesture Handling Message
     ======================================== */
  .gm-style-mot {
    background: rgba(0, 0, 0, 0.8) !important;
    color: white !important;
    font-size: 13px !important;
    padding: 12px 20px !important;
    border-radius: 8px !important;
    font-family: 'Montserrat', sans-serif !important;
  }

  /* ========================================
     Landscape Mobile Adjustments
     ======================================== */
  @media (max-height: 500px) and (orientation: landscape) {
    .properties-map-container {
      height: 280px;
    }

    .properties-map-container.expanded {
      height: 90vh;
    }

    .map-header {
      padding: 8px 12px 20px;
    }

    .map-popup {
      width: 280px;
      max-height: 90vh;
      overflow-y: auto;
    }

    .popup-image {
      height: 100px;
    }

    .popup-content {
      padding: 10px 12px 12px;
    }

    .popup-price {
      font-size: 18px;
      margin-bottom: 10px;
    }
  }

  /* ========================================
     High DPI / Retina Display
     ======================================== */
  @media (-webkit-min-device-pixel-ratio: 2), (min-resolution: 192dpi) {
    .loading-spinner {
      border-width: 1.5px;
    }

    .legend-marker {
      border-width: 1.5px;
    }
  }

  /* ========================================
     Reduced Motion Preference
     ======================================== */
  @media (prefers-reduced-motion: reduce) {
    .properties-map-container {
      transition: none;
    }

    .map-loading {
      transition: none;
    }

    .loading-spinner {
      animation: none;
    }

    .gm-style-iw {
      animation: none !important;
    }

    .popup-image {
      transition: none;
    }

    .popup-link {
      transition: none;
    }

    .expand-btn {
      transition: none;
    }
  }
`;

