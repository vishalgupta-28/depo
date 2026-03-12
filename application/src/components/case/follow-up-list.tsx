import React from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '@/store';
import { ListPlus } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';

export function FollowUpList() {
    const { liveFollowUps } = useSelector((state: RootState) => state.questions);

    if (liveFollowUps.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground p-6">
                <ListPlus className="h-12 w-12 mb-4 opacity-20" />
                <p>No follow-up questions generated yet.</p>
            </div>
        );
    }

    return (
        <ScrollArea className="h-full">
            <div className="p-4 space-y-4">
                <h3 className="font-semibold text-lg flex items-center gap-2">
                    <ListPlus className="h-5 w-5 text-primary" />
                    Suggested Follow-Ups
                </h3>
                {liveFollowUps.map((followUp, index) => (
                    <div key={index} className="border border-primary/20 bg-primary/5 rounded-lg p-4">
                        <p className="font-medium text-sm mb-2">{followUp.question}</p>
                        <p className="text-xs text-muted-foreground italic">
                            Rationale: {followUp.answer}
                        </p>
                    </div>
                ))}
            </div>
        </ScrollArea>
    );
}
