import { type LucideIcon } from "lucide-react"

interface OnboardingSlideProps {
  icon: LucideIcon
  title: string
  description: string
}

export function OnboardingSlide({
  icon: Icon,
  title,
  description,
}: OnboardingSlideProps) {
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
        <Icon className="h-8 w-8 text-foreground" />
      </div>

      <h2 className="mt-6 text-lg font-semibold tracking-tight">{title}</h2>

      <p className="mt-4 max-w-md text-muted-foreground">{description}</p>
    </div>
  )
}
