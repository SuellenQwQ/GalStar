interface LiquidSwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  accent?: 'emerald' | 'blue'
}

export function LiquidSwitch({
  checked,
  onChange,
  disabled = false,
  accent = 'emerald'
}: LiquidSwitchProps) {
  const activeTrack =
    accent === 'emerald'
      ? 'bg-[var(--guard)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.28)]'
      : 'bg-[var(--accent)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.28)]'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        if (!disabled) onChange(!checked)
      }}
      className={`relative inline-flex h-[26px] w-[46px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] disabled:cursor-not-allowed disabled:opacity-45 ${
        checked ? activeTrack : 'bg-[var(--switch-off)]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-[22px] w-[22px] transform rounded-full bg-white shadow-[0_2px_5px_rgba(0,0,0,0.26),0_0_1px_rgba(0,0,0,0.18)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          checked ? 'translate-x-[20px]' : 'translate-x-0'
        }`}
      />
    </button>
  )
}
