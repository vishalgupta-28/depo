import React from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '@/store';
import { AlertTriangle, FileText } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';

export function RedFlagList() {
    const { redFlags } = useSelector((state: RootState) => state.redflags);

    if (redFlags.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground p-6">
                <AlertTriangle className="h-12 w-12 mb-4 opacity-20" />
                <p>No red flags detected yet.</p>
            </div>
        );
    }

    return (
        <ScrollArea className="h-full">
            <div className="p-4 space-y-4">
                <h3 className="font-semibold text-lg flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-destructive" />
                    Detected Red Flags
                </h3>
                {redFlags.map((flag, index) => (
                    <div key={index} className="border border-destructive/30 bg-destructive/5 rounded-lg p-4">
                        <div className="flex justify-between items-start mb-2">
                            <Badge variant={flag.severity === 'high' ? 'destructive' : 'outline'}>
                                {flag.severity.toUpperCase()}
                            </Badge>
                        </div>
                        <p className="text-sm font-medium mb-2">{flag.reasoning}</p>

                        {flag.relevant_docs && flag.relevant_docs.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-destructive/20">
                                <p className="text-xs font-semibold mb-1 flex items-center gap-1">
                                    <FileText className="h-3 w-3" /> Relevant Documents:
                                </p>
                                <ul className="text-xs text-muted-foreground list-disc pl-4 space-y-1">
                                    {flag.relevant_docs.map((doc, i) => (
                                        <li key={i}>{doc.substring(0, 100)}...</li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </ScrollArea>
    );
}
