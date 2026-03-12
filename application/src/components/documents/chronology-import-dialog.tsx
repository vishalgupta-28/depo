"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { getAuthToken } from "@/lib/utils"
import { API_ENDPOINTS } from "@/action/endpoint"
import { apiPost } from "@/action/server"

interface ChronologyImportDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    caseId?: string
    onSuccess?: () => void
}

export function ChronologyImportDialog({
    open,
    onOpenChange,
    caseId,
    onSuccess,
}: ChronologyImportDialogProps) {
    const [jsonContent, setJsonContent] = React.useState("")
    const [isSubmitting, setIsSubmitting] = React.useState(false)

    const handleSubmit = async () => {
        if (!caseId) {
            toast.error("Case ID is missing.")
            return
        }

        if (!jsonContent.trim()) {
            toast.error("Please enter JSON content.")
            return
        }

        let parsedJson
        try {
            parsedJson = JSON.parse(jsonContent)
            if (!parsedJson.chronology || !Array.isArray(parsedJson.chronology)) {
                // If the user pasted just the array, wrap it
                if (Array.isArray(parsedJson)) {
                    parsedJson = { chronology: parsedJson }
                } else {
                    throw new Error("Invalid format. Expected { chronology: [...] } or [...]")
                }
            }
        } catch (e) {
            toast.error("Invalid JSON syntax.")
            return
        }

        setIsSubmitting(true)

        try {
            const response = await apiPost(API_ENDPOINTS.IMPORT_CHRONOLOGY(caseId), {
                body: parsedJson,
                includeAuth: true
            });

            if (!response.success) {
                throw new Error(response.error || "Failed to import chronology");
            }

            toast.success("Chronology imported successfully.")

            setJsonContent("")
            onOpenChange(false)
            if (onSuccess) {
                onSuccess()
            }
        } catch (error: any) {
            toast.error(error.message)
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[600px]">
                <DialogHeader>
                    <DialogTitle>Import Chronology</DialogTitle>
                    <DialogDescription>
                        Paste the chronology JSON data below. It will be processed and embedded.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                    <Textarea
                        placeholder='{"chronology": [{"treatment_date": "...", ...}]}'
                        className="h-[300px] font-mono text-xs"
                        value={jsonContent}
                        onChange={(e) => setJsonContent(e.target.value)}
                    />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                        Cancel
                    </Button>
                    <Button onClick={handleSubmit} disabled={isSubmitting}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Import
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
