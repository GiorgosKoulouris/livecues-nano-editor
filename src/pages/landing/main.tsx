import { browserBluetooth } from '../../session/webBluetooth';
import { mountPage } from '../mountPage';
import { LandingPage } from './LandingPage';

mountPage(<LandingPage supported={browserBluetooth() !== undefined} />);
