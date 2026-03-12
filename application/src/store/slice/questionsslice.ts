import { createSlice, PayloadAction } from '@reduxjs/toolkit';

// Question interface matching backend schema
export interface Question {
    id: string;
    caseId: string;
    authorId: string | null;
    text: string;
    priority: number;
    rationale: string | null;
    linkedChunkIds: string[];
    documentId: string | null;
    pageNumber: number | null;
    followups: any[] | null;
    createdAt: string;
    updatedAt: string;
    isAsked?: boolean;
}

interface QuestionState {
    loading: boolean;
    error: string | null;
    questions: Question[];
    currentCaseId: string | null;
    liveFollowUps: any[];
}

const initialState: QuestionState = {
    loading: false,
    error: null,
    questions: [],
    currentCaseId: null,
    liveFollowUps: [],
};

const questionSlice = createSlice({
    name: 'questions',
    initialState,
    reducers: {
        setQuestions: (state, action: PayloadAction<{ caseId: string; questions: Question[] }>) => {
            state.questions = action.payload.questions;
            state.currentCaseId = action.payload.caseId;
        },
        clearQuestions: (state) => {
            state.questions = [];
            state.currentCaseId = null;
            state.liveFollowUps = [];
        },
        clearError: (state) => {
            state.error = null;
        },
        setLoading: (state, action: PayloadAction<boolean>) => {
            state.loading = action.payload;
        },
        setError: (state, action: PayloadAction<string>) => {
            state.error = action.payload;
        },
        markQuestionAsAsked: (state, action: PayloadAction<string>) => {
            const question = state.questions.find(q => q.id === action.payload);
            if (question) {
                question.isAsked = true;
            }
        },
        addLiveFollowUp: (state, action: PayloadAction<any>) => {
            state.liveFollowUps.push(action.payload);
        }
    }
});

export const { setQuestions, clearQuestions, clearError, setLoading, setError, markQuestionAsAsked, addLiveFollowUp } = questionSlice.actions;
export default questionSlice.reducer;
