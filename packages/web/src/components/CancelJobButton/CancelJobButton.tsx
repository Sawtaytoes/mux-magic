import { Button } from "@charcuterie/ui"
import { Square } from "lucide-react"
import { useState } from "react"
import { apiBase } from "../../apiBase"

export const CancelJobButton = ({
  jobId,
}: {
  jobId: string
}) => {
  const [isDisabled, setIsDisabled] = useState(false)

  const handleClick = async () => {
    setIsDisabled(true)
    try {
      await fetch(`${apiBase}/jobs/${jobId}`, {
        method: "DELETE",
      })
    } catch {
      setIsDisabled(false)
    }
  }

  return (
    <Button
      iconStart={
        <Square aria-hidden="true" className="size-3.5" />
      }
      intent="danger"
      appearance="soft"
      size="sm"
      onClick={handleClick}
      isDisabled={isDisabled}
      title={`Cancel this job (DELETE /jobs/${jobId})`}
    >
      Cancel
    </Button>
  )
}
