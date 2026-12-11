import React, { useState } from "react";
import { BottomSheet } from "./BottomSheet";

/**
 * BottomSheet Component Demo
 *
 * Interactive showcase of the responsive BottomSheet component.
 * Resize your browser to see it adapt:
 * - Desktop (>= 768px): Centered modal with backdrop
 * - Mobile (< 768px): Bottom sheet with swipe-to-close
 */
export function BottomSheetDemo() {
  const [isBadgesOpen, setIsBadgesOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [currentWidth, setCurrentWidth] = useState(window.innerWidth);

  React.useEffect(() => {
    const handleResize = () => setCurrentWidth(window.innerWidth);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const isMobile = currentWidth < 768;

  return (
    <div className="min-h-screen bg-gradient-to-br from-soft via-light to-soft">
      {/* Header */}
      <div className="border-b border-borderLight bg-light/50 shadow-sm">
        <div className="mx-auto max-w-4xl px-6 py-8 sm:px-8">
          <h1 className="mb-1 text-4xl font-bold text-dark">BottomSheet Component</h1>
          <p className="text-gray">Responsive modal that adapts to screen size</p>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto max-w-4xl px-6 py-12 sm:px-8">
        {/* Viewport Info */}
        <div className="mb-8 rounded-xl border-2 border-primary/20 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray">Current Viewport</p>
              <p className="text-2xl font-bold text-dark">{currentWidth}px</p>
            </div>
            <div className="rounded-lg bg-primary/10 px-4 py-2">
              <p className="text-sm font-semibold text-primary">
                {isMobile ? "📱 Mobile Mode" : "🖥️ Desktop Mode"}
              </p>
            </div>
          </div>
        </div>

        {/* Demo Buttons */}
        <div className="mb-12 grid gap-4 sm:grid-cols-2">
          <button
            onClick={() => setIsBadgesOpen(true)}
            className="group relative overflow-hidden rounded-xl bg-gradient-to-br from-primary to-primary/80 px-6 py-4 font-bold text-dark shadow-lg transition-all hover:shadow-xl hover:-translate-y-1"
          >
            <div className="absolute inset-0 bg-white/0 group-hover:bg-white/10 transition-colors" />
            <span className="relative block text-lg">🏆 Open Badges</span>
            <span className="relative text-xs opacity-80">Try swiping down on mobile</span>
          </button>

          <button
            onClick={() => setIsLeaderboardOpen(true)}
            className="group relative overflow-hidden rounded-xl bg-gradient-to-br from-secondary to-secondary/80 px-6 py-4 font-bold text-dark shadow-lg transition-all hover:shadow-xl hover:-translate-y-1"
          >
            <div className="absolute inset-0 bg-white/0 group-hover:bg-white/10 transition-colors" />
            <span className="relative block text-lg">🏅 Open Leaderboard</span>
            <span className="relative text-xs opacity-80">Press Escape to close</span>
          </button>
        </div>

        {/* Features Grid */}
        <div className="mb-12">
          <h2 className="mb-6 text-2xl font-bold text-dark">Features</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: "📱", title: "Mobile-First", desc: "Slides from bottom on phones" },
              { icon: "🖥️", title: "Desktop Aware", desc: "Centered modal on large screens" },
              { icon: "👆", title: "Swipe to Close", desc: "Swipe down 50px to dismiss" },
              { icon: "⌨️", title: "Keyboard Support", desc: "Press Escape anytime" },
              { icon: "🎭", title: "Backdrop Overlay", desc: "Click to close (optional)" },
              { icon: "🔒", title: "Scroll Lock", desc: "Body scroll locked when open" },
            ].map((feature, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-borderLight bg-white p-4 shadow-sm hover:shadow-md transition-shadow"
              >
                <span className="text-3xl">{feature.icon}</span>
                <h3 className="mt-2 font-bold text-dark">{feature.title}</h3>
                <p className="text-sm text-gray">{feature.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Instructions */}
        <div className="rounded-lg bg-white p-6 shadow-sm border border-borderLight">
          <h2 className="mb-4 text-xl font-bold text-dark">How to Test</h2>
          <ul className="space-y-2 text-sm">
            <li className="flex items-start gap-3">
              <span className="text-primary font-bold">1.</span>
              <span>Click a button above to open a modal</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="text-primary font-bold">2.</span>
              <span>
                {isMobile
                  ? "Swipe down or press Escape to close"
                  : "Click the overlay or press Escape to close"}
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="text-primary font-bold">3.</span>
              <span>Resize your browser to see the other mode</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Badges Modal */}
      {isBadgesOpen && (
        <BottomSheet onClose={() => setIsBadgesOpen(false)}>
          <div className="relative max-h-full w-11/12 max-w-4xl animate-modal-in overflow-y-auto overflow-x-hidden rounded-2xl bg-soft bg-none px-4 pb-6 pt-6 shadow-2xl sm:px-6 sm:pt-8 md:fixed md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:z-50 md:w-11/12 md:py-20">
            <button
              className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-red/10 text-2xl font-bold leading-none text-red hover:bg-red/20 transition-colors"
              onClick={() => setIsBadgesOpen(false)}
              aria-label="Close modal"
            >
              ×
            </button>

            <h2 className="mb-6 text-3xl font-bold text-dark">🏆 Your Badges</h2>

            <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-5">
              {[
                { icon: "🏆", name: "Champion", earned: true },
                { icon: "⭐", name: "Star Player", earned: true },
                { icon: "🎯", name: "Accuracy Master", earned: true },
                { icon: "🔥", name: "On Fire", earned: false },
                { icon: "💪", name: "Strong Solver", earned: false },
                { icon: "🧠", name: "Brilliant Mind", earned: true },
                { icon: "🚀", name: "Rising Star", earned: false },
                { icon: "✨", name: "Brilliant", earned: true },
              ].map((badge, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col items-center rounded-xl border-2 p-4 text-center transition-all ${
                    badge.earned
                      ? "border-primary/30 bg-gradient-to-br from-primary/5 to-accent/5"
                      : "border-borderLight bg-light/50 opacity-50"
                  }`}
                >
                  <span className="text-3xl mb-2">{badge.icon}</span>
                  <span className="text-xs font-bold text-dark">{badge.name}</span>
                  {badge.earned && (
                    <span className="mt-1.5 text-xs font-semibold text-primary">✓ Earned</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </BottomSheet>
      )}

      {/* Leaderboard Modal */}
      {isLeaderboardOpen && (
        <BottomSheet onClose={() => setIsLeaderboardOpen(false)}>
          <div className="relative max-h-full w-11/12 max-w-4xl animate-modal-in overflow-y-auto overflow-x-hidden rounded-2xl bg-soft bg-none px-4 pb-6 pt-6 shadow-2xl sm:px-6 sm:pt-8 md:fixed md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:z-50 md:w-11/12 md:py-20">
            <button
              className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-red/10 text-2xl font-bold leading-none text-red hover:bg-red/20 transition-colors"
              onClick={() => setIsLeaderboardOpen(false)}
              aria-label="Close modal"
            >
              ×
            </button>

            <h2 className="mb-6 text-3xl font-bold text-dark">🏅 Leaderboard</h2>

            <div className="space-y-3">
              {[
                { rank: 1, name: "Alice Chen", score: 2500, record: "15W-2D-3L", medal: "👑" },
                { rank: 2, name: "Bob Smith", score: 2300, record: "14W-3D-2L", medal: "🥈" },
                { rank: 3, name: "Carol Davis", score: 2100, record: "12W-5D-3L", medal: "🥉" },
                { rank: 4, name: "David Lee", score: 1950, record: "11W-4D-5L", medal: null },
              ].map((player, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg bg-white border border-borderLight p-4 hover:shadow-md transition-shadow"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold w-8 text-center text-primary">
                      {player.medal || player.rank}
                    </span>
                    <div>
                      <div className="font-bold text-dark">{player.name}</div>
                      <div className="text-xs text-gray">{player.record}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-primary">{player.score}</div>
                    <div className="text-xs text-gray">Points</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
