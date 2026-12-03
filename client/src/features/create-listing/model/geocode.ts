interface GeoObjectPoint {
  pos: string;
}

interface GeoObject {
  Point: GeoObjectPoint;
}

interface FeatureMember {
  GeoObject: GeoObject;
}

interface GeoObjectCollection {
  featureMember: FeatureMember[];
}

interface ResponseData {
  GeoObjectCollection: GeoObjectCollection;
}

export interface ApiResponse {
  response: ResponseData;
}
