import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { RedFlagMessage } from '@/types/session';

interface RedFlagState {
    redFlags: RedFlagMessage['data'][];
}

const initialState: RedFlagState = {
    redFlags: [],
};

const redFlagSlice = createSlice({
    name: 'redflags',
    initialState,
    reducers: {
        addRedFlag: (state, action: PayloadAction<RedFlagMessage['data']>) => {
            state.redFlags.push(action.payload);
        },
        clearRedFlags: (state) => {
            state.redFlags = [];
        },
    }
});

export const { addRedFlag, clearRedFlags } = redFlagSlice.actions;
export default redFlagSlice.reducer;
