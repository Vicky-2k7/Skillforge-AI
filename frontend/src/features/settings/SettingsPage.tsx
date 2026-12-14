import { zodResolver } from "@hookform/resolvers/zod";
import { BookOpen, MessageCircleQuestion, Save, UserRound } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/useToast";

const settingsSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(100),
  learnerCategory: z.enum(["school", "college", "competitive_exam", "independent", "professional"]),
  timezone: z.string().trim().min(2, "Enter a valid IANA timezone like UTC or Asia/Kolkata."),
  defaultExplanationDepth: z.enum(["beginner", "intermediate", "advanced", "exam_focused"]),
  preferredQuizDifficulty: z.enum(["adaptive", "easy", "medium", "hard"]),
  dailyStudyGoalMinutes: z.coerce
    .number()
    .int()
    .min(5, "Minimum daily goal is 5 minutes.")
    .max(720, "Maximum daily goal is 720 minutes."),
  tutorHintStrictness: z.enum(["socratic", "guided", "concise"]),
});

type SettingsValues = z.infer<typeof settingsSchema>;

export function SettingsPage() {
  const { toast } = useToast();

  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      fullName: "",
      learnerCategory: "college",
      timezone: "UTC",
      defaultExplanationDepth: "intermediate",
      preferredQuizDifficulty: "adaptive",
      dailyStudyGoalMinutes: 45,
      tutorHintStrictness: "socratic",
    },
  });

  const onSave = (values: SettingsValues) => {
    toast({
      variant: "warning",
      title: "Preferences are validated, not saved yet",
      description:
        "Checked the profile for " +
        values.fullName +
        " (" +
        values.dailyStudyGoalMinutes +
        "m/day goal).",
    });
  };

  return (
    <form onSubmit={handleSubmit(onSave)} noValidate className="min-w-0">
      <div className="border-b border-border pb-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-soft">
          Personal learning
        </p>
        <h2 className="mt-1 font-heading text-[17px] font-bold text-foreground">Make this workspace yours</h2>
        <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-foreground-secondary">
          Set your learner profile and choose how study sessions should be tailored.
        </p>
      </div>

      <section className="border-b border-border py-6">
        <div className="flex items-center gap-2.5">
          <UserRound aria-hidden="true" className="h-4 w-4 text-foreground-muted" />
          <h3 className="font-heading text-[13px] font-bold text-foreground">Learner profile</h3>
        </div>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
          Your learning context and timezone help shape the workspace and future revision dates.
        </p>
        <div className="mt-4 grid min-w-0 max-w-3xl gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="settings-name">Full name</Label>
            <Input
              id="settings-name"
              placeholder="Your name"
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? "settings-name-error" : undefined}
              {...register("fullName")}
            />
            {errors.fullName ? <p id="settings-name-error" className="text-xs text-danger">{errors.fullName.message}</p> : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-category">Learner category</Label>
            <Controller
              control={control}
              name="learnerCategory"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="settings-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="school">School student</SelectItem>
                    <SelectItem value="college">College student</SelectItem>
                    <SelectItem value="competitive_exam">Competitive exam candidate</SelectItem>
                    <SelectItem value="independent">Independent learner</SelectItem>
                    <SelectItem value="professional">Professional</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="settings-tz">Timezone</Label>
            <Input
              id="settings-tz"
              className="font-mono"
              aria-invalid={Boolean(errors.timezone)}
              aria-describedby={errors.timezone ? "settings-tz-error" : undefined}
              {...register("timezone")}
            />
            {errors.timezone ? <p id="settings-tz-error" className="text-xs text-danger">{errors.timezone.message}</p> : null}
          </div>
        </div>
      </section>

      <section className="border-b border-border py-6">
        <div className="flex items-center gap-2.5">
          <BookOpen aria-hidden="true" className="h-4 w-4 text-foreground-muted" />
          <h3 className="font-heading text-[13px] font-bold text-foreground">Learning preferences</h3>
        </div>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
          Choose the explanation depth, quiz challenge, and daily pace that feel right for you.
        </p>
        <div className="mt-4 grid min-w-0 max-w-3xl gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="settings-depth">Default explanation depth</Label>
            <Controller
              control={control}
              name="defaultExplanationDepth"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="settings-depth"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="beginner">Beginner</SelectItem>
                    <SelectItem value="intermediate">Intermediate</SelectItem>
                    <SelectItem value="advanced">Advanced</SelectItem>
                    <SelectItem value="exam_focused">Exam focused</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-difficulty">Preferred quiz difficulty</Label>
            <Controller
              control={control}
              name="preferredQuizDifficulty"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="settings-difficulty"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="adaptive">Adaptive</SelectItem>
                    <SelectItem value="easy">Easy</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="hard">Hard</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="settings-goal">Daily study goal (minutes)</Label>
            <div className="relative max-w-[280px]">
              <Input
                id="settings-goal"
                type="number"
                min={5}
                max={720}
                className="pr-16"
                aria-invalid={Boolean(errors.dailyStudyGoalMinutes)}
                aria-describedby={errors.dailyStudyGoalMinutes ? "settings-goal-error" : "settings-goal-help"}
                {...register("dailyStudyGoalMinutes")}
              />
              <span className="pointer-events-none absolute right-3.5 top-3 text-[11px] text-foreground-muted">minutes</span>
            </div>
            {errors.dailyStudyGoalMinutes ? (
              <p id="settings-goal-error" className="text-xs text-danger">{errors.dailyStudyGoalMinutes.message}</p>
            ) : (
              <p id="settings-goal-help" className="text-[10px] text-foreground-muted">
                Choose a goal from 5 minutes to 12 hours.
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="border-b border-border py-6">
        <div className="flex items-center gap-2.5">
          <MessageCircleQuestion aria-hidden="true" className="h-4 w-4 text-foreground-muted" />
          <h3 className="font-heading text-[13px] font-bold text-foreground">Tutor guidance</h3>
        </div>
        <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-foreground-muted">
          Adjust how much help the tutor offers before you reach an answer.
        </p>
        <div className="mt-4 max-w-xl space-y-1.5">
          <Label htmlFor="settings-tutor">Guidance style</Label>
          <Controller
            control={control}
            name="tutorHintStrictness"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="settings-tutor"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="socratic">Socratic · questions before answers</SelectItem>
                  <SelectItem value="guided">Guided · progressive hints</SelectItem>
                  <SelectItem value="concise">Concise · direct explanations</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>
      </section>

      <div className="flex flex-col gap-3 border-t border-border py-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-[11px] leading-relaxed text-foreground-muted">
          Preferences are checked on this device but not saved yet. Profile sync is not connected.
        </p>
        <Button type="submit" className="sm:min-w-48">
          <Save aria-hidden="true" className="h-4 w-4" />
          Validate preferences
        </Button>
      </div>
    </form>
  );
}
