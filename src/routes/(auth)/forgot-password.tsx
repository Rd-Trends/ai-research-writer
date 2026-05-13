import { createFileRoute, Link } from "@tanstack/react-router"
import { useState } from "react"
import { useForm } from "@tanstack/react-form"
import { z } from "zod"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { requestPasswordReset } from "@/lib/auth-client"
import { toast } from "sonner"

export const Route = createFileRoute("/(auth)/forgot-password")({
  component: ForgotPasswordForm,
})

const forgotPasswordSchema = z.object({
  email: z.email("Please enter a valid email address"),
})

function ForgotPasswordForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null)

  const form = useForm({
    defaultValues: {
      email: "",
    },
    validators: {
      onChange: forgotPasswordSchema,
    },
    onSubmit: async ({ value }) => {
      const { error } = await requestPasswordReset({
        email: value.email,
        redirectTo: "/reset-password",
      })
      if (error) {
        toast.error(error.message ?? "Something went wrong. Please try again.")
      } else {
        setSubmittedEmail(value.email)
      }
    },
  })

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Forgot your password?</CardTitle>
          <CardDescription>
            Enter your email and we&apos;ll send you a reset link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {submittedEmail ? (
            <div className="flex flex-col items-center gap-3 py-2 text-center text-sm">
              <p className="text-muted-foreground">
                If an account exists for{" "}
                <span className="font-medium text-foreground">
                  {submittedEmail}
                </span>
                , you will receive a password reset link shortly.
              </p>
              <Link
                to="/login"
                className="text-primary underline-offset-4 hover:underline"
              >
                Back to login
              </Link>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                e.stopPropagation()
                form.handleSubmit()
              }}
            >
              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => (
                  <FieldGroup>
                    <form.Field name="email">
                      {(field) => {
                        const hasError =
                          field.state.meta.isTouched &&
                          field.state.meta.errors.length > 0
                        return (
                          <Field>
                            <FieldLabel htmlFor={field.name}>Email</FieldLabel>
                            <Input
                              id={field.name}
                              type="email"
                              placeholder="m@example.com"
                              value={field.state.value}
                              onChange={(e) =>
                                field.handleChange(e.target.value)
                              }
                              onBlur={field.handleBlur}
                              disabled={isSubmitting}
                              aria-invalid={hasError || undefined}
                            />
                            <FieldError errors={field.state.meta.errors} />
                          </Field>
                        )
                      }}
                    </form.Field>

                    <Field>
                      <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? "Sending…" : "Send Reset Link"}
                      </Button>
                      <FieldDescription className="text-center">
                        Remember your password?{" "}
                        <Link to="/login">Back to login</Link>
                      </FieldDescription>
                    </Field>
                  </FieldGroup>
                )}
              </form.Subscribe>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
