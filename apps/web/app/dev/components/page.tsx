import { notFound } from "next/navigation"

import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import { Field, FieldDescription, FieldError } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { Kbd } from "@/core/components/ui/kbd"
import { Label } from "@/core/components/ui/label"
import { Progress } from "@/core/components/ui/progress"
import { Separator } from "@/core/components/ui/separator"
import { StatusBadge } from "@/core/components/ui/status-badge"
import { Switch } from "@/core/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { env } from "@/env"

const VARIANTS = [
	"default",
	"secondary",
	"outline",
	"ghost",
	"destructive",
	"gold",
	"link",
] as const
const TONES = ["success", "warning", "destructive", "info", "neutral"] as const

/** Dev-only review page for the core components. Use the theme toggle for light and dark. */
export default function ComponentGallery() {
	if (env.NODE_ENV === "production") notFound()

	return (
		<div className="bg-canvas min-h-svh">
			<main className="mx-auto flex max-w-3xl flex-col gap-8 p-6">
				<h1 className="text-2xl font-semibold">Core components</h1>

				<section className="flex flex-col gap-3">
					<h2 className="text-lg font-medium">Button</h2>
					<div className="flex flex-wrap gap-2">
						{VARIANTS.map(v => (
							<Button key={v} variant={v}>
								{v}
							</Button>
						))}
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<Button size="xs">xs</Button>
						<Button size="sm">sm</Button>
						<Button>default</Button>
						<Button size="lg">lg</Button>
						<Button disabled>disabled</Button>
					</div>
				</section>

				<section className="flex flex-col gap-3">
					<h2 className="text-lg font-medium">Status</h2>
					<div className="flex flex-wrap gap-2">
						{TONES.map(t => (
							<StatusBadge key={t} tone={t}>
								{t}
							</StatusBadge>
						))}
						<Badge>Badge</Badge>
						<Badge variant="outline">Outline</Badge>
					</div>
				</section>

				<section className="flex flex-col gap-3">
					<h2 className="text-lg font-medium">Fields</h2>
					<Field>
						<Label htmlFor="g-name">Full name</Label>
						<Input id="g-name" placeholder="Juan Dela Cruz" />
						<FieldDescription>As shown on your ID.</FieldDescription>
					</Field>
					<Field data-invalid>
						<Label htmlFor="g-email">Email</Label>
						<Input id="g-email" aria-invalid defaultValue="not-an-email" />
						<FieldError>Enter a valid email address.</FieldError>
					</Field>
					<Field>
						<Label htmlFor="g-notes">Notes</Label>
						<Textarea id="g-notes" />
					</Field>
				</section>

				<section className="flex flex-col gap-3">
					<h2 className="text-lg font-medium">Tabs</h2>
					<Tabs defaultValue="a">
						<TabsList>
							<TabsTrigger value="a">Open</TabsTrigger>
							<TabsTrigger value="b">Closed</TabsTrigger>
						</TabsList>
						<TabsContent value="a">Open items</TabsContent>
						<TabsContent value="b">Closed items</TabsContent>
					</Tabs>
				</section>

				<section className="flex flex-wrap items-center gap-4">
					<Avatar>
						<AvatarFallback>AL</AvatarFallback>
					</Avatar>
					<Kbd>Ctrl</Kbd>
					<Switch aria-label="Switch" defaultChecked />
					<Checkbox aria-label="Checkbox" defaultChecked />
					<div className="w-40">
						<Progress value={60} />
					</div>
				</section>
				<Separator />
			</main>
		</div>
	)
}
