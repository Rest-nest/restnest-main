export const propertyMapStyles = `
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
    color: #c9a961;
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
    color: rgba(255, 255, 255, 0.55);
    font-size: 12px;
    padding-left: 26px;
  }

  .expand-btn {
    background: rgba(0, 0, 0, 0.6);
    border: 1px solid rgba(201, 169, 97, 0.3);
    border-radius: 6px;
    color: #c9a961;
    padding: 10px;
    cursor: pointer;
    transition: all 0.25s ease;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .expand-btn:hover {
    background: rgba(201, 169, 97, 0.2);
    border-color: #c9a961;
    transform: scale(1.05);
  }

  .expand-btn svg {
    width: 18px;
    height: 18px;
  }

  .map-element {
    width: 100%;
    height: 100%;
  }

  .map-loading {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    background: #1a1a1a;
    color: rgba(255, 255, 255, 0.65);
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
    border-top-color: #c9a961;
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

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
    background: #c9a961;
    border-radius: 50%;
    border: 2px solid #1a1a1a;
    flex-shrink: 0;
  }

  .map-popup {
    width: 280px;
    background: linear-gradient(180deg, #1a1a1a 0%, #222 100%);
    overflow: hidden;
    border-radius: 12px;
    color: white;
  }

  .popup-image {
    width: 100%;
    height: 160px;
    object-fit: cover;
    display: block;
  }

  .popup-content {
    padding: 16px 18px 18px;
  }

  .popup-title {
    font-size: 17px;
    font-weight: 600;
    margin: 0 0 6px 0;
    line-height: 1.3;
  }

  .popup-location {
    font-size: 12px;
    color: #c9a961;
    margin: 0 0 14px 0;
  }

  .popup-details {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.65);
    margin-bottom: 14px;
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .popup-price {
    font-size: 22px;
    font-weight: 700;
    color: #c9a961;
    margin-bottom: 14px;
  }

  .popup-price span {
    font-size: 13px;
    font-weight: 400;
    color: rgba(255, 255, 255, 0.55);
  }

  .popup-link {
    display: block;
    text-align: center;
    background: linear-gradient(135deg, #c9a961 0%, #b8954d 100%);
    color: #000;
    padding: 12px 16px;
    text-decoration: none;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    border-radius: 6px;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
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
  }
`
