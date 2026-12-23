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
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
        <Icon className="h-8 w-8 text-primary" />
      </div>

      <h2 className="mt-6 metric-value text-foreground">{title}</h2>

      <p className="mt-4 max-w-md text-muted-foreground">{description}</p>
    </div>
  )
}
