import { NativeModules } from 'react-native';

const { ArCoreModule } = NativeModules;

export interface ArCoreModuleInterface {
  checkArCoreAvailability(): Promise<string>;
  installArCore(): Promise<string>;
  initializeSession(): Promise<boolean>;
  stopSession(): void;
}

export default ArCoreModule as ArCoreModuleInterface;
