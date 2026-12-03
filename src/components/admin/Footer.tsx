import React from 'react';

export function Footer() {
  return (
    <footer className="border-t border-gray-100 bg-white mt-auto">
      <div className="dashboard-shell px-4 py-5 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center justify-between gap-3 text-xs text-gray-500 md:flex-row">
          <div>{'(c)'} {new Date().getFullYear()} RestNest. All rights reserved.</div>
        </div>
      </div>
    </footer>
  );
}
