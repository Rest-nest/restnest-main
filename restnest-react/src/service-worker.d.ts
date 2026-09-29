// Service Worker type declarations
declare const self: ServiceWorkerGlobalScope & {
  skipWaiting: () => void;
  clients: Clients;
};

declare module '*.avif' {
  const src: string;
  export default src;
}

export {};
