import { useForm } from "@tanstack/react-form"
import { createFileRoute, Link, useRouter } from "@tanstack/react-router"
import { toast } from "sonner"
import { z } from "zod"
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
import { signUp } from "@/lib/auth-client"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/(auth)/signup")({
  component: SignupForm,
})

const signupSchema = z
  .object({
    name: z.string().min(1, "Full name is required"),
    email: z.string().email("Please enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    error: "Passwords don't match",
    path: ["confirmPassword"], // path of error
  })

function SignupForm({ className, ...props }: React.ComponentProps<"div">) {
  const router = useRouter()
  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
    validators: {
      onChange: signupSchema,
    },
    onSubmit: async ({ value }) => {
      const { error } = await signUp.email({
        name: value.name,
        email: value.email,
        password: value.password,
      })
      if (error) {
        toast.error(
          error.message ?? "Could not create account. Please try again."
        )
      } else {
        await router.navigate({ to: "/dashboard" })
      }
    },
  })

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Create your account</CardTitle>
          <CardDescription>
            Enter your details below to create your account
          </CardDescription>
        </CardHeader>
        <CardContent>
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
                  <form.Field name="name">
                    {(field) => {
                      const hasError =
                        field.state.meta.isTouched &&
                        field.state.meta.errors.length > 0
                      return (
                        <Field>
                          <FieldLabel htmlFor={field.name}>
                            Full Name
                          </FieldLabel>
                          <Input
                            id={field.name}
                            type="text"
                            placeholder="John Doe"
                            value={field.state.value}
                            onChange={(e) => field.handleChange(e.target.value)}
                            onBlur={field.handleBlur}
                            disabled={isSubmitting}
                            aria-invalid={hasError || undefined}
                          />
                          <FieldError errors={field.state.meta.errors} />
                        </Field>
                      )
                    }}
                  </form.Field>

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
                            onChange={(e) => field.handleChange(e.target.value)}
                            onBlur={field.handleBlur}
                            disabled={isSubmitting}
                            aria-invalid={hasError || undefined}
                          />
                          <FieldError errors={field.state.meta.errors} />
                        </Field>
                      )
                    }}
                  </form.Field>

                  <div className="grid grid-cols-2 gap-4">
                    <form.Field name="password">
                      {(field) => {
                        const hasError =
                          field.state.meta.isTouched &&
                          field.state.meta.errors.length > 0
                        return (
                          <Field>
                            <FieldLabel htmlFor={field.name}>
                              Password
                            </FieldLabel>
                            <Input
                              id={field.name}
                              type="password"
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

                    <form.Field name="confirmPassword">
                      {(field) => {
                        const hasError =
                          field.state.meta.isTouched &&
                          field.state.meta.errors.length > 0
                        return (
                          <Field>
                            <FieldLabel htmlFor={field.name}>
                              Confirm Password
                            </FieldLabel>
                            <Input
                              id={field.name}
                              type="password"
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
                  </div>

                  <FieldDescription>
                    Password must be at least 8 characters long.
                  </FieldDescription>

                  <Field>
                    <Button type="submit" disabled={isSubmitting}>
                      {isSubmitting ? "Creating account…" : "Create Account"}
                    </Button>
                    <FieldDescription className="text-center">
                      Already have an account? <Link to="/login">Sign in</Link>
                    </FieldDescription>
                  </Field>
                </FieldGroup>
              )}
            </form.Subscribe>
          </form>
        </CardContent>
      </Card>
      <FieldDescription className="px-6 text-center">
        By clicking continue, you agree to our{" "}
        <span className="underline">Terms of Service</span> and{" "}
        <span className="underline">Privacy Policy</span>.
      </FieldDescription>
    </div>
  )
}
