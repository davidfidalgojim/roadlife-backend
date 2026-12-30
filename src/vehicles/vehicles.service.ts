import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { ImageStorage, type UploadedImage } from '../storage/image-storage.js';
import { User } from '../users/entities/user.entity.js';
import { Vehicle } from './vehicle.entity.js';
import type { CreateVehicleDto, UpdateVehicleDto } from './vehicle.dto.js';
import { VehicleImage } from './vehicle-image.entity.js';
import { VehicleModification } from './vehicle-modification.entity.js';
import type { CreateVehicleModificationDto, UpdateVehicleModificationDto } from './vehicle-modification.dto.js';

@Injectable()
export class VehiclesService {
  constructor(@InjectDataSource() private readonly database: DataSource, private readonly storage: ImageStorage) {}

  private async owned(userId: string, id: string, manager = this.database.manager, lock = false) {
    const vehicle = await manager.findOne(Vehicle, {where:{id,userId}, ...(lock ? {lock:{mode:'pessimistic_write' as const}} : {})});
    if (!vehicle) throw new NotFoundException();
    return vehicle;
  }

  private ownerLock(manager: EntityManager, userId: string) {
    return manager.findOneOrFail(User, {where:{id:userId},lock:{mode:'pessimistic_write'}});
  }

  private async view(vehicle: Vehicle) {
    const primaryImage = await this.database.manager.findOneBy(VehicleImage, {vehicleId:vehicle.id,isPrimary:true});
    const fields: Partial<Vehicle> = {...vehicle};
    delete fields.userId;
    return {...fields, primaryImageId:primaryImage?.id ?? null};
  }

  async list(userId: string) {
    const vehicles = await this.database.manager.find(Vehicle,{where:{userId},order:{isActive:'DESC',createdAt:'ASC'}});
    return Promise.all(vehicles.map(vehicle => this.view(vehicle)));
  }

  async active(userId: string) {
    const vehicle = await this.database.manager.findOneBy(Vehicle,{userId,isActive:true});
    return vehicle ? this.view(vehicle) : null;
  }

  async get(userId: string, id: string) { return this.view(await this.owned(userId,id)); }

  async create(userId: string, body: CreateVehicleDto) {
    const vehicle = await this.database.transaction(async manager => {
      await this.ownerLock(manager,userId);
      const isActive = !await manager.existsBy(Vehicle,{userId,isActive:true});
      return manager.save(Vehicle,manager.create(Vehicle,{...body,userId,isActive}));
    });
    return this.view(vehicle);
  }

  async edit(userId: string, id: string, body: UpdateVehicleDto) {
    const vehicle = await this.database.transaction(async manager => {
      const current = await this.owned(userId,id,manager,true);
      return manager.save(Vehicle, Object.assign(current,body));
    });
    return this.view(vehicle);
  }

  async activate(userId: string, id: string) {
    await this.database.transaction(async manager => {
      await this.ownerLock(manager,userId);
      await this.owned(userId,id,manager,true);
      await manager.update(Vehicle,{userId,isActive:true},{isActive:false});
      await manager.update(Vehicle,{userId,id},{isActive:true});
    });
    return this.get(userId,id);
  }

  async remove(userId: string, id: string) {
    const images = await this.database.transaction(async manager => {
      await this.ownerLock(manager,userId);
      const vehicle = await this.owned(userId,id,manager,true);
      const images = await manager.find(VehicleImage,{where:{vehicleId:id}, select:{id:true,storageKey:true}});
      await manager.delete(Vehicle,{id,userId});
      if (vehicle.isActive) {
        const next = await manager.findOne(Vehicle,{where:{userId},order:{createdAt:'ASC',id:'ASC'}});
        if (next) await manager.update(Vehicle,{id:next.id},{isActive:true});
      }
      return images;
    });
    await Promise.all(images.map(image => this.storage.remove(image.storageKey)));
  }

  async modifications(userId: string, id: string) {
    await this.owned(userId,id);
    return this.database.manager.find(VehicleModification,{where:{vehicleId:id},order:{createdAt:'DESC'}});
  }

  async modification(userId: string, id: string, modificationId: string, manager = this.database.manager) {
    await this.owned(userId,id,manager);
    const modification = await manager.findOneBy(VehicleModification,{id:modificationId,vehicleId:id});
    if (!modification) throw new NotFoundException();
    return modification;
  }

  async addModification(userId: string, id: string, body: CreateVehicleModificationDto) {
    return this.database.transaction(async manager => {
      await this.owned(userId,id,manager,true);
      return manager.save(VehicleModification, manager.create(VehicleModification,{...body,vehicleId:id}));
    });
  }

  async editModification(userId: string, id: string, modificationId: string, body: UpdateVehicleModificationDto) {
    return this.database.transaction(async manager => {
      await this.owned(userId,id,manager,true);
      const current = await this.modification(userId,id,modificationId,manager);
      return manager.save(VehicleModification,Object.assign(current,body));
    });
  }

  async removeModification(userId: string, id: string, modificationId: string) {
    await this.database.transaction(async manager => {
      await this.owned(userId,id,manager,true);
      await this.modification(userId,id,modificationId,manager);
      await manager.delete(VehicleModification,{id:modificationId,vehicleId:id});
    });
  }

  async images(userId: string, id: string) {
    await this.owned(userId,id);
    return this.database.manager.find(VehicleImage,{where:{vehicleId:id},order:{isPrimary:'DESC',sortOrder:'ASC'}});
  }

  async addImage(userId: string, id: string, file?: UploadedImage) {
    await this.owned(userId,id);
    const stored = await this.storage.store(file);
    try {
      return await this.database.transaction(async manager => {
        await this.owned(userId,id,manager,true);
        const existing = await manager.find(VehicleImage,{where:{vehicleId:id},order:{sortOrder:'DESC'}});
        if (existing.length >= 12) throw new ConflictException('El vehículo ya tiene 12 fotos.');
        const image = await manager.save(VehicleImage,manager.create(VehicleImage,{
          vehicleId:id,storageKey:stored.key,size:stored.size,mimeType:'image/webp',
          sortOrder:(existing[0]?.sortOrder ?? -1)+1,isPrimary:!existing.some(item => item.isPrimary),
        }));
        const data: Partial<VehicleImage> = {...image};
        delete data.storageKey;
        return data;
      });
    } catch (error) {
      await this.storage.remove(stored.key);
      throw error;
    }
  }

  private async image(manager: EntityManager,id: string,imageId: string) {
    const image = await manager.findOne(VehicleImage,{where:{id:imageId,vehicleId:id},select:{id:true,storageKey:true,isPrimary:true}});
    if (!image) throw new NotFoundException();
    return image;
  }

  async primary(userId: string,id: string,imageId: string) {
    await this.database.transaction(async manager => {
      await this.owned(userId,id,manager,true);
      await this.image(manager,id,imageId);
      await manager.update(VehicleImage,{vehicleId:id,isPrimary:true},{isPrimary:false});
      await manager.update(VehicleImage,{vehicleId:id,id:imageId},{isPrimary:true});
    });
    return this.images(userId,id);
  }

  async removeImage(userId: string,id: string,imageId: string) {
    const key = await this.database.transaction(async manager => {
      await this.owned(userId,id,manager,true);
      const image = await this.image(manager,id,imageId);
      await manager.delete(VehicleImage,{id:imageId,vehicleId:id});
      if (image.isPrimary) {
        const next = await manager.findOne(VehicleImage,{where:{vehicleId:id},order:{sortOrder:'ASC'}});
        if (next) await manager.update(VehicleImage,{id:next.id},{isPrimary:true});
      }
      return image.storageKey;
    });
    await this.storage.remove(key);
  }

  async imageContent(userId: string,id: string,imageId: string) {
    await this.owned(userId,id);
    return this.storage.read((await this.image(this.database.manager,id,imageId)).storageKey);
  }
}
