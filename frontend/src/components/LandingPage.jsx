import Logo from "./Logo";

export default function LandingPage({ onGetStarted }) {
  const features = [
    {
      icon: "sync_alt",
      title: "Bi-Directional Sync",
      description: "Move libraries between platforms instantly. Changes propagate both ways with zero latency.",
    },
    {
      icon: "search_check",
      title: "Smart Track Matching",
      description: "Proprietary ISRC and tag verification ensures the exact version of the track is found every single time.",
    },
    {
      icon: "schedule",
      title: "Scheduled Syncs",
      description: "Set it and forget it. Automation engines monitor your favorites and keep libraries mirrored on a custom interval.",
    },
  ];

  const plans = [
    {
      name: "Starter",
      price: "$0",
      description: "Perfect for casual listeners shifting smaller libraries.",
      features: [
        "Up to 100 tracks per sync",
        "Manual sync trigger",
        "Standard metadata verification",
        "Community support"
      ]
    },
    {
      name: "Pro",
      price: "$5",
      period: "/mo",
      description: "For active music lovers demanding perfect library parity.",
      features: [
        "Unlimited tracks per sync",
        "Automatic scheduled runs",
        "Priority mismatch resolution",
        "High-fidelity tag matching",
        "Email support"
      ],
      popular: true
    },
    {
      name: "Enterprise",
      price: "Custom",
      description: "For power curators, DJs, and music professionals.",
      features: [
        "Real-time instant syncing",
        "Multi-account management",
        "Dedicated API access",
        "24/7 dedicated account manager",
        "Custom sync intervals"
      ]
    }
  ];

  return (
    <div className="min-h-screen bg-black text-white selection:bg-white selection:text-black font-sans overflow-x-hidden">
      {/* TopAppBar */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-black/80 backdrop-blur-md border-b border-outline-variant">
        <div className="flex items-center justify-between px-unit-8 py-unit-4 max-w-6xl mx-auto">
          <Logo />
          <div className="hidden md:flex items-center gap-unit-8">
            <a className="text-xs font-mono text-on-surface-variant hover:text-white transition-colors" href="#features">FEATURES</a>
            <a className="text-xs font-mono text-on-surface-variant hover:text-white transition-colors" href="#pricing">PRICING</a>
          </div>
          <button
            onClick={onGetStarted}
            className="px-unit-6 py-unit-2 bg-white text-black text-xs font-bold uppercase tracking-wider hover:bg-neutral-200 transition-colors border border-white"
          >
            Get Started
          </button>
        </div>
      </nav>

      <main className="pt-unit-16">
        {/* Hero Section */}
        <section className="min-h-[90vh] flex flex-col justify-center items-center text-center px-unit-4 py-unit-12">
          <div className="max-w-4xl mx-auto">
            <h1 className="text-display-lg font-extrabold tracking-tighter leading-tight mb-unit-6 bg-gradient-to-b from-white to-neutral-500 bg-clip-text text-transparent">
              Sync your music.<br />With absolute precision.
            </h1>
            <p className="text-body-lg text-on-surface-variant mb-unit-12 max-w-2xl mx-auto">
              The premium, bi-directional music synchronization platform. Perfect parity between Spotify and YouTube Music, built with smart matching technology.
            </p>
            <div className="flex flex-col sm:flex-row gap-unit-4 justify-center items-center">
              <button
                onClick={onGetStarted}
                className="w-full sm:w-auto px-unit-8 py-unit-4 bg-white text-black text-sm font-bold uppercase tracking-wider hover:bg-neutral-200 transition-colors border border-white"
              >
                Connect Spotify
              </button>
              <button
                onClick={onGetStarted}
                className="w-full sm:w-auto px-unit-8 py-unit-4 bg-transparent text-white text-sm font-bold uppercase tracking-wider border border-white hover:bg-white/10 transition-colors"
              >
                Connect YouTube Music
              </button>
            </div>
          </div>

          {/* Abstract Hero Art */}
          <div className="mt-unit-16 w-full max-w-4xl aspect-video border border-outline-variant bg-neutral-900/20 relative overflow-hidden flex items-center justify-center">
            <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-transparent z-10" />
            <div className="flex gap-unit-4 items-center z-0 relative">
              <div className="w-[2px] h-32 bg-neutral-800 animate-[pulse_1.5s_infinite_ease-in-out]" />
              <div className="w-[2px] h-48 bg-neutral-600 animate-[pulse_1.5s_infinite_ease-in-out_200ms]" />
              <div className="w-[2px] h-64 bg-white animate-[pulse_1.5s_infinite_ease-in-out_400ms]" />
              <div className="w-[2px] h-48 bg-neutral-600 animate-[pulse_1.5s_infinite_ease-in-out_600ms]" />
              <div className="w-[2px] h-32 bg-neutral-800 animate-[pulse_1.5s_infinite_ease-in-out_800ms]" />
            </div>
          </div>
        </section>

        {/* Stats Row */}
        <section className="border-y border-outline-variant py-unit-12 bg-neutral-950">
          <div className="max-w-6xl mx-auto px-unit-8 grid grid-cols-1 md:grid-cols-3 gap-unit-8 text-center md:text-left">
            <div className="flex flex-col gap-unit-1">
              <div className="text-display-sm font-black text-white">10K+</div>
              <div className="text-xs font-mono text-on-surface-variant uppercase tracking-widest">Active Listeners</div>
            </div>
            <div className="flex flex-col gap-unit-1">
              <div className="text-display-sm font-black text-white">50K+</div>
              <div className="text-xs font-mono text-on-surface-variant uppercase tracking-widest">Playlists Mirrored</div>
            </div>
            <div className="flex flex-col gap-unit-1">
              <div className="text-display-sm font-black text-white">99.9%</div>
              <div className="text-xs font-mono text-on-surface-variant uppercase tracking-widest">Parity Accuracy</div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section id="features" className="py-unit-20 px-unit-8 max-w-6xl mx-auto scroll-mt-unit-16">
          <div className="text-center md:text-left mb-unit-12">
            <h2 className="text-headline-lg font-black tracking-tight mb-unit-2">Core Capabilities</h2>
            <p className="text-sm text-on-surface-variant">Designed for audiophiles who demand flawless libraries.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-unit-6">
            {features.map((feature, index) => (
              <div key={index} className="border border-outline-variant p-unit-8 border-l-2 border-l-white hover:bg-neutral-900/30 transition-colors duration-300">
                <div className="mb-unit-4 flex items-center justify-center w-12 h-12 border border-outline-variant bg-neutral-950">
                  <span className="material-symbols-outlined text-white text-2xl">{feature.icon}</span>
                </div>
                <h3 className="text-sm font-bold uppercase tracking-wider mb-unit-2">{feature.title}</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">{feature.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing Section */}
        <section id="pricing" className="py-unit-20 border-t border-outline-variant bg-neutral-950 scroll-mt-unit-16">
          <div className="max-w-6xl mx-auto px-unit-8">
            <div className="text-center mb-unit-16">
              <h2 className="text-headline-lg font-black tracking-tight mb-unit-2">Pricing Plans</h2>
              <p className="text-sm text-on-surface-variant">Choose the sync model that matches your library scope.</p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-unit-8 items-stretch">
              {plans.map((plan, idx) => (
                <div 
                  key={idx} 
                  className={`flex flex-col justify-between border p-unit-8 relative transition-all duration-300 ${
                    plan.popular 
                      ? 'border-white bg-neutral-900/50 shadow-lg shadow-white/5' 
                      : 'border-outline-variant bg-black'
                  }`}
                >
                  {plan.popular && (
                    <span className="absolute -top-unit-3 right-unit-6 bg-white text-black text-[10px] font-mono font-black uppercase tracking-wider px-unit-2 py-1">
                      Most Popular
                    </span>
                  )}
                  
                  <div>
                    <h3 className="text-xs font-mono font-bold uppercase tracking-widest text-on-surface-variant mb-unit-1">
                      {plan.name}
                    </h3>
                    <div className="flex items-baseline gap-1 mb-unit-4">
                      <span className="text-display-md font-black">{plan.price}</span>
                      {plan.period && <span className="text-xs text-on-surface-variant font-mono">{plan.period}</span>}
                    </div>
                    <p className="text-xs text-on-surface-variant mb-unit-6 leading-relaxed">
                      {plan.description}
                    </p>
                    
                    <div className="h-[1px] bg-outline-variant mb-unit-6" />
                    
                    <ul className="space-y-unit-3 mb-unit-8">
                      {plan.features.map((feat, fIdx) => (
                        <li key={fIdx} className="flex items-center gap-unit-2 text-xs text-neutral-300">
                          <span className="material-symbols-outlined text-[14px] text-white">check</span>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    onClick={onGetStarted}
                    className={`w-full py-unit-3 font-mono text-xs font-black uppercase tracking-widest transition-colors ${
                      plan.popular 
                        ? 'bg-white text-black hover:bg-neutral-200' 
                        : 'bg-transparent text-white border border-outline hover:border-white hover:bg-white/5'
                    }`}
                  >
                    Select Plan
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Footer CTA */}
        <section className="py-unit-20 border-t border-outline-variant">
          <div className="max-w-6xl mx-auto px-unit-8">
            <div className="border border-outline-variant p-unit-12 flex flex-col md:flex-row items-center justify-between gap-unit-8 bg-neutral-900/10">
              <div>
                <h2 className="text-headline-md font-black tracking-tight mb-unit-2">Ready to sync?</h2>
                <p className="text-xs text-on-surface-variant">Start shifting your playlists instantly with perfect metadata matching.</p>
              </div>
              <button
                onClick={onGetStarted}
                className="w-full md:w-auto px-unit-12 py-unit-4 bg-white text-black text-xs font-bold uppercase tracking-wider hover:bg-neutral-200 transition-colors border border-white shrink-0"
              >
                Start Free Trial
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-outline-variant bg-neutral-950">
        <div className="flex flex-col md:flex-row justify-between items-center px-unit-8 py-unit-8 max-w-6xl mx-auto gap-unit-4">
          <div>
            <div className="text-xs font-mono font-bold text-white uppercase tracking-widest">MŪSYNC</div>
            <p className="text-xs text-on-surface-variant mt-unit-1">© 2026 MuSync. All rights reserved. Precision mirroring.</p>
          </div>
          <div className="flex gap-unit-6">
            <a className="text-xs text-on-surface-variant hover:text-white transition-colors underline" href="#">Privacy</a>
            <a className="text-xs text-on-surface-variant hover:text-white transition-colors underline" href="#">Terms</a>
            <a className="text-xs text-on-surface-variant hover:text-white transition-colors underline" href="#">GitHub</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
