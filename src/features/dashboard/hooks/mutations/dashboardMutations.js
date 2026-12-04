import { useMutation, useQueryClient } from "@tanstack/react-query";
import { 
    createNotification,
    updateNotification,
    deleteNotification,
} from "../../services/notificationService";
import { useToast } from "@chakra-ui/react";

// ✅ Crear comunicado / notificación
export const useCreateNotification = () => {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: createNotification,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["systemAnnouncements"] });
      queryClient.invalidateQueries({ queryKey: ["pushStats"] });
      queryClient.invalidateQueries({ queryKey: ["announcementMeta"] });
      toast({
        title: "Comunicado publicado",
        description: "El comunicado se guardó correctamente.",
        status: "success",
        duration: 4000,
        isClosable: true,
        position: "top",
      });
    },
    onError: (error) => {
      toast({
        title: "Error al crear",
        description: error?.response?.data?.message || "No se pudo crear el comunicado.",
        status: "error",
        duration: 4000,
        isClosable: true,
        position: "top",
      });
    },
  });
};

// ✅ Actualizar comunicado / notificación
export const useUpdateNotification = () => {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: ({ id, data }) => updateNotification(id, data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["systemAnnouncements"] });
      queryClient.invalidateQueries({ queryKey: ["pushStats"] });
      queryClient.invalidateQueries({ queryKey: ["announcementMeta"] });
      queryClient.invalidateQueries({ queryKey: ["notification", variables.id] });
      toast({
        title: "Comunicado actualizado",
        description: "Los cambios se guardaron correctamente.",
        status: "success",
        duration: 4000,
        isClosable: true,
        position: "top",
      });
    },
    onError: (error) => {
      toast({
        title: "Error al actualizar",
        description: error?.response?.data?.message || "No se pudo actualizar el comunicado.",
        status: "error",
        duration: 4000,
        isClosable: true,
        position: "top",
      });
    },
  });
};

// ✅ Eliminar comunicado / notificación
export const useDeleteNotification = () => {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: deleteNotification,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["systemAnnouncements"] });
      queryClient.invalidateQueries({ queryKey: ["pushStats"] });
      queryClient.invalidateQueries({ queryKey: ["announcementMeta"] });
      toast({
        title: "Comunicado eliminado",
        description: "El comunicado se retiró correctamente.",
        status: "success",
        duration: 4000,
        isClosable: true,
        position: "top",
      });
    },
    onError: (error) => {
      toast({
        title: "Error al eliminar",
        description: error?.response?.data?.message || "No se pudo eliminar el comunicado.",
        status: "error",
        duration: 4000,
        isClosable: true,
        position: "top",
      });
    },
  });
};
