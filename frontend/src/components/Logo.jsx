export default function Logo({ className = "w-8 h-8", withText = true }) {
  return (
    <div className="flex items-center gap-2">
      <img 
        src="/musync-logo.png" 
        alt="MuSync Logo" 
        className={`${className} object-contain`} 
      />
      {withText && (
        <span className="text-base tracking-tight text-white">
          <span className="font-normal">Mu</span><span className="font-bold">Sync</span>
        </span>
      )}
    </div>
  );
}

