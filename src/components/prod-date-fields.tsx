"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/action-form";
import { dateDaysBefore } from "@/lib/prod-dates";

export function ProdDateFields({
  defaultPlannedEndDate = "",
  defaultDeliveryForecast = "",
  suggestPlannedEnd = false,
}: {
  defaultPlannedEndDate?: string | null;
  defaultDeliveryForecast?: string | null;
  suggestPlannedEnd?: boolean;
}) {
  const [deliveryForecast, setDeliveryForecast] = useState(defaultDeliveryForecast ?? "");
  const [plannedEnd, setPlannedEnd] = useState(defaultPlannedEndDate ?? "");
  const suggestedEnd = suggestPlannedEnd ? dateDaysBefore(deliveryForecast, 1) : null;

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Início previsto">
        <input
          name="planned_start_date"
          type="date"
          className={inputClass}
          value={dateDaysBefore(deliveryForecast, 15) ?? ""}
          readOnly
          aria-readonly="true"
        />
        <span className="mt-1 block text-xs text-muted-foreground">
          Calculado automaticamente 15 dias antes da entrega prevista.
        </span>
      </Field>
      <Field label="Conclusão prevista">
        <input
          name="planned_end_date"
          type="date"
          className={inputClass}
          value={plannedEnd || suggestedEnd || ""}
          onChange={(event) => setPlannedEnd(event.target.value)}
        />
        {suggestPlannedEnd && (
          <span className="mt-1 block text-xs text-muted-foreground">
            Sugestão de um dia antes da entrega. Você pode escolher outra data.
          </span>
        )}
      </Field>
      <Field label="Entrega prevista">
        <input
          name="delivery_forecast"
          type="date"
          className={inputClass}
          value={deliveryForecast}
          onChange={(event) => setDeliveryForecast(event.target.value)}
        />
      </Field>
    </div>
  );
}
