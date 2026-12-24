import {createContext,useContext} from 'react';
import type {CloudAccount} from './cloudSync';
export type Session={account:CloudAccount|null;offline:boolean};
export const CloudSession=createContext<Session>({account:null,offline:false});
export const useCloudSession=()=>useContext(CloudSession);
